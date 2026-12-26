import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

function resolveEncryptionKey(): Buffer {
  const raw = process.env.SCHEDULER_ENCRYPTION_KEY?.trim();
  if (raw) {
    const key = Buffer.from(raw, "base64");
    if (key.length === 32) return key;
    throw new Error("SCHEDULER_ENCRYPTION_KEY must be base64-encoded 32 bytes.");
  }
  const path = resolve(process.env.SCHEDULER_DATA_DIR ?? "./data", "encryption.key");
  if (existsSync(path)) {
    const key = Buffer.from(readFileSync(path, "utf8").trim(), "base64");
    if (key.length === 32) return key;
  }
  const key = randomBytes(32);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, key.toString("base64"), { mode: 0o600 });
  return key;
}

const generatedApiKey = process.env.SCHEDULER_API_KEY?.trim() || "";
export const config = {
  port: Number(process.env.PORT ?? 3000),
  apiKey:
    generatedApiKey || randomBytes(32).toString("base64url"),
  encryptionKey: resolveEncryptionKey(),
  dbPath: process.env.SCHEDULER_DB_PATH
    ?? resolve(process.env.SCHEDULER_DATA_DIR ?? "./data", "scheduler.sqlite"),
  pollIntervalMs: Number(process.env.SCHEDULER_POLL_INTERVAL_MS ?? 15_000),
  leaseMs: Number(process.env.SCHEDULER_LEASE_MS ?? 5 * 60_000),
  maxRecipients: Number(process.env.SCHEDULER_MAX_RECIPIENTS ?? 100),
  maxAttachmentBytes: Number(process.env.SCHEDULER_MAX_ATTACHMENT_BYTES ?? 10 * 1024 * 1024),
  maxScheduledHorizonMs: 1000 * 60 * 60 * 24 * 365 * 2,
  maxAttempts: Number(process.env.SCHEDULER_MAX_ATTEMPTS ?? 3),
  deliveryDelayMs: Number(process.env.SCHEDULER_DELIVERY_DELAY_MS ?? 3_000),
};

if (!process.env.SCHEDULER_API_KEY) {
  console.warn("SCHEDULER_API_KEY not set; using an ephemeral key. Set it in production.");
  console.log(`Scheduler API key: ${config.apiKey}`);
}
