import { config } from "./config";
import { decryptSecret } from "./crypto";
import type { Store } from "./db";
import { createTransport, sendMessage } from "./mail";
import type { ClaimedJob } from "./db";
import type { DeliveryStatus, Job, SmtpSettingsInput } from "./types";

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const backoff = (attempt: number) => Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt - 1));

interface WorkerDeps {
  store: Store;
  broadcast: (job: Job) => void;
}

function setDelivery(
  job: Job,
  store: Store,
  recipientIndex: number,
  status: DeliveryStatus,
  messageId: string | null,
  error: string | null,
  attempts: number,
  now: number,
) {
  const email = job.recipients[recipientIndex]?.email ?? "";
  store.updateDelivery(job.id, recipientIndex, email, status, messageId, error, attempts, now);
  const delivery = job.deliveries[recipientIndex];
  if (delivery) {
    delivery.status = status;
    delivery.messageId = messageId;
    delivery.error = error;
    delivery.attempts = attempts;
  }
}

async function processJob(job: ClaimedJob, deps: WorkerDeps) {
  const { store, broadcast } = deps;
  let transport;
  try {
    const smtp = JSON.parse(
      decryptSecret(config.encryptionKey, job.smtpCiphertext),
    ) as SmtpSettingsInput;
    transport = createTransport(smtp);
    const startedAt = Date.now();
    let aborted = false;
    const indices = job.deliveries.map((delivery) => delivery.recipientIndex);

    for (let position = 0; position < indices.length; position += 1) {
      if (aborted) break;
      const index = indices[position];
      const current = job.deliveries[index];
      if (current.status === "sent" || current.status === "skipped") {
        if (position < indices.length - 1) await sleep(config.deliveryDelayMs);
        continue;
      }

      let succeeded = false;
      while (!succeeded) {
        if (current.attempts >= config.maxAttempts) break;
        if (store.countAttemptsSince(startedAt - 24 * 60 * 60 * 1000) >= job.dailyLimit) {
          setDelivery(job, store, index, "failed", null, "Daily recipient limit reached.", current.attempts, Date.now());
          aborted = true;
          break;
        }

        store.recordAttempt(job.id, index, Date.now());
        const attempts = current.attempts + 1;
        try {
          const messageId = await sendMessage(transport, {
            from: { name: job.fromName, email: job.fromEmail },
            to: job.recipients[index],
            cc: job.cc,
            bcc: job.bcc,
            subject: job.subject,
            body: job.body,
            htmlBody: job.htmlBody ?? undefined,
            attachments: job.attachments,
          });
          setDelivery(job, store, index, "sent", messageId, null, attempts, Date.now());
          succeeded = true;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          setDelivery(job, store, index, "failed", null, message, attempts, Date.now());
          if (attempts < config.maxAttempts) await sleep(backoff(attempts));
        }
      }
      if (position < indices.length - 1 && !aborted) await sleep(config.deliveryDelayMs);
    }

    if (aborted) {
      for (const delivery of job.deliveries) {
        if (delivery.status === "pending" || delivery.status === "sending") {
          setDelivery(job, store, delivery.recipientIndex, "skipped", null, "Stopped: daily recipient limit reached.", delivery.attempts, Date.now());
        }
      }
    }

    const sentCount = job.deliveries.filter((delivery) => delivery.status === "sent").length;
    const status: Job["status"] =
      sentCount === job.deliveries.length
        ? "sent"
        : sentCount > 0
          ? "partial"
          : "failed";
    const failedCount = job.deliveries.filter((delivery) => delivery.status === "failed").length;

    store.finalizeJob(
      job.id,
      status,
      sentCount > 0 ? Date.now() : null,
      failedCount > 0 ? "Some deliveries failed." : null,
      Date.now(),
    );
    const updated = store.getJob(job.id);
    if (updated) broadcast(updated);
  } catch (error) {
    console.error(`Could not process job ${job.id}:`, error);
    store.finalizeJob(
      job.id,
      "failed",
      null,
      error instanceof Error ? error.message : String(error),
      Date.now(),
    );
    const updated = store.getJob(job.id);
    if (updated) broadcast(updated);
  } finally {
    transport?.close();
  }
}

export function startWorker(store: Store, broadcast: (job: Job) => void) {
  const deps: WorkerDeps = { store, broadcast };
  const workerId = `worker-${process.pid}-${Date.now()}`;
  let running = false;

  const tick = () => {
    if (running) return;
    running = true;
    const now = Date.now();
    let claimed: ClaimedJob[] = [];
    try {
      claimed = store.claimDueJobs(now, workerId, now + config.leaseMs, 10);
    } catch (error) {
      console.error("Could not claim due jobs:", error);
      running = false;
      return;
    }
    void (async () => {
      try {
        for (const job of claimed) await processJob(job, deps);
      } catch (error) {
        console.error("Scheduler loop error:", error);
      } finally {
        running = false;
      }
    })();
  };

  const timer = setInterval(tick, config.pollIntervalMs);
  tick();

  return { stop: () => clearInterval(timer) };
}
