import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo, Server as NetServer } from "node:net";
import { randomBytes } from "node:crypto";
import { SMTPServer } from "smtp-server";
import type { CreateScheduleInput } from "../src/types";

const dataDir = mkdtempSync(join(tmpdir(), "scheduler-test-"));
process.env.SCHEDULER_DATA_DIR = dataDir;
process.env.SCHEDULER_DB_PATH = join(dataDir, "test.sqlite");
process.env.SCHEDULER_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SCHEDULER_API_KEY = "test-api-key";
process.env.SCHEDULER_POLL_INTERVAL_MS = "25";
process.env.SCHEDULER_DELIVERY_DELAY_MS = "0";

const { config } = await import("../src/config");
const { Store } = await import("../src/db");
const { createApp } = await import("../src/app");
const { startWorker } = await import("../src/worker");
const { validateCreateSchedule } = await import("../src/validate");
const { encryptSecret, decryptSecret } = await import("../src/crypto");

function startSink() {
  const messages: string[] = [];
  const server = new SMTPServer({
    secure: false,
    disabledCommands: ["AUTH", "STARTTLS"],
    onData(stream, _session, callback) {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      stream.on("end", () => {
        messages.push(Buffer.concat(chunks).toString("utf8"));
        callback();
      });
      stream.on("error", (error: Error) => callback(error));
    },
  });
  return new Promise<{ server: SMTPServer; netServer: NetServer; port: number; messages: string[] }>(
    (resolve, reject) => {
      server.once("error", reject);
      const netServer = server.listen({ port: 0, host: "127.0.0.1" }, () => {
        resolve({ server, netServer, port: (netServer.address() as AddressInfo).port, messages });
      });
    },
  );
}

async function waitFor(predicate: () => Promise<boolean>, timeoutMs = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return false;
}

function sampleInput(overrides: Partial<CreateScheduleInput> = {}): CreateScheduleInput {
  return {
    recipients: [{ name: "Alice", email: "alice@example.com" }],
    cc: [],
    bcc: [],
    subject: "Hello {{name}}",
    body: "Hi {{name}}",
    attachments: [],
    scheduledAt: new Date(Date.now() + 60_000).toISOString(),
    from: { name: "Test", email: "test@example.com" },
    smtp: { host: "127.0.0.1", port: 2525, security: "starttls", username: "u", password: "p" },
    dailyLimit: 100,
    ...overrides,
  };
}

test("validateCreateSchedule accepts valid input and rejects bad input", () => {
  const valid = validateCreateSchedule(sampleInput(), 100, 10 * 1024 * 1024);
  assert.equal(valid.ok, true);
  if (!valid.ok) return;
  assert.equal(valid.value.recipients.length, 1);
  assert.equal(valid.value.smtp.security, "starttls");

  assert.equal(validateCreateSchedule({ ...sampleInput(), recipients: [] }, 100, 1024).ok, false);
  assert.equal(
    validateCreateSchedule({ ...sampleInput(), recipients: [{ name: "X", email: "bad" }] }, 100, 1024).ok,
    false,
  );
  assert.equal(validateCreateSchedule({ ...sampleInput(), scheduledAt: "nope" }, 100, 1024).ok, false);
  assert.equal(
    validateCreateSchedule(
      {
        ...sampleInput(),
        attachments: [
          { name: "a.txt", contentType: "text/plain", size: 5, data: Buffer.from("hello").toString("base64") },
        ],
      },
      100,
      4,
    ).ok,
    false,
  );
});

test("encryption round-trips and detects tampering", () => {
  const key = randomBytes(32);
  const ciphertext = encryptSecret(key, "secret-password");
  assert.equal(decryptSecret(key, ciphertext), "secret-password");
  const tampered = Buffer.from(ciphertext);
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => decryptSecret(key, tampered));
});

test("store create/claim/finalize/cancel lifecycle", () => {
  const store = new Store(join(dataDir, "unit.sqlite"));
  const ciphertext = encryptSecret(config.encryptionKey, JSON.stringify(sampleInput().smtp));
  const now = Date.now();
  const id = store.createJob(sampleInput(), ciphertext, "unit-key", now, now + 60_000);

  const job = store.getJob(id);
  assert.equal(job?.status, "scheduled");
  assert.equal(job?.deliveries.length, 1);

  const claimed = store.claimDueJobs(now + 60_001, "w1", now + 60_001 + 5000, 10);
  assert.equal(claimed.length, 1);
  assert.equal(claimed[0]?.status, "sending");

  store.finalizeJob(id, "sent", now + 60_002, null, now + 60_003);
  assert.equal(store.getJob(id)?.status, "sent");

  const cancelId = store.createJob(sampleInput(), ciphertext, "unit-cancel", now, now + 120_000);
  assert.equal(store.cancelJob(cancelId, now), "cancelled");
  assert.equal(store.getJob(cancelId)?.status, "cancelled");

  store.close();
});

test(
  "scheduled email is delivered and idempotent re-post does not duplicate",
  { timeout: 20000 },
  async (t) => {
    const sink = await startSink();
    t.after(() => sink.netServer.close());

    const store = new Store(config.dbPath);
    const app = createApp(store, config.apiKey);
    await new Promise<void>((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    const worker = startWorker(store, app.broadcastJob);
    t.after(() => {
      worker.stop();
      app.close();
      store.close();
    });

    const post = (body: unknown, key?: string) =>
      fetch(`${baseUrl}/api/v1/schedules`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": config.apiKey,
          ...(key ? { "idempotency-key": key } : {}),
        },
        body: JSON.stringify(body),
      });

    const body = {
      ...sampleInput(),
      recipients: [
        { name: "Alice", email: "alice@example.com" },
        { name: "Bob", email: "bob@example.com" },
      ],
      scheduledAt: new Date(Date.now() + 1000).toISOString(),
      smtp: { ...sampleInput().smtp, port: sink.port },
    };

    const created = await post(body, "happy-key");
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as { id: string; status: string; deliveries: unknown[] };
    assert.equal(createdBody.status, "scheduled");
    assert.equal(createdBody.deliveries.length, 2);

    const sent = await waitFor(async () => {
      const response = await fetch(`${baseUrl}/api/v1/schedules/${createdBody.id}`, {
        headers: { "x-api-key": config.apiKey },
      });
      return ((await response.json()) as { status: string }).status === "sent";
    });
    assert.equal(sent, true);
    assert.equal(sink.messages.length, 2);
    assert.match(sink.messages[0] ?? "", /alice@example\.com/);
    assert.match(sink.messages[1] ?? "", /bob@example\.com/);
    assert.match(sink.messages[0] ?? "", /Hello Alice/);

    const before = sink.messages.length;
    const again = await post(
      { ...body, scheduledAt: new Date(Date.now() + 120_000).toISOString() },
      "happy-key",
    );
    assert.equal(again.status, 200);
    assert.equal(((await again.json()) as { id: string }).id, createdBody.id);
    assert.equal(sink.messages.length, before);

    const cancelBody = {
      ...body,
      recipients: [{ name: "Carol", email: "carol@example.com" }],
      scheduledAt: new Date(Date.now() + 10_000).toISOString(),
    };
    const cancelCreated = await post(cancelBody, "cancel-key");
    const cancelJob = (await cancelCreated.json()) as { id: string };
    const cancelled = await fetch(`${baseUrl}/api/v1/schedules/${cancelJob.id}`, {
      method: "DELETE",
      headers: { "x-api-key": config.apiKey },
    });
    assert.equal(cancelled.status, 204);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(sink.messages.length, before);
    const status = (await (
      await fetch(`${baseUrl}/api/v1/schedules/${cancelJob.id}`, {
        headers: { "x-api-key": config.apiKey },
      })
    ).json()) as { status: string };
    assert.equal(status.status, "cancelled");
  },
);
