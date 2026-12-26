import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import type {
  CreateScheduleInput,
  DeliveryRecord,
  DeliveryStatus,
  Job,
  JobStatus,
  Recipient,
} from "./types";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    idempotency_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL,
    scheduled_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    sent_at INTEGER,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    daily_limit INTEGER NOT NULL,
    from_name TEXT NOT NULL,
    from_email TEXT NOT NULL,
    recipients TEXT NOT NULL,
    cc TEXT NOT NULL,
    bcc TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    html_body TEXT,
    attachments TEXT NOT NULL,
    smtp_ciphertext BLOB,
    worker_id TEXT,
    lease_until INTEGER
  );
  CREATE INDEX IF NOT EXISTS jobs_due ON jobs(status, scheduled_at);
  CREATE INDEX IF NOT EXISTS jobs_scheduled_at ON jobs(scheduled_at DESC);

  CREATE TABLE IF NOT EXISTS deliveries (
    job_id TEXT NOT NULL,
    recipient_index INTEGER NOT NULL,
    email TEXT NOT NULL,
    status TEXT NOT NULL,
    message_id TEXT,
    error TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (job_id, recipient_index)
  );

  CREATE TABLE IF NOT EXISTS send_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT NOT NULL,
    recipient_index INTEGER NOT NULL,
    attempted_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS send_log_attempted_at ON send_log(attempted_at);
`;

interface JobRow {
  id: string;
  status: JobStatus;
  scheduled_at: number;
  created_at: number;
  updated_at: number;
  sent_at: number | null;
  attempts: number;
  last_error: string | null;
  daily_limit: number;
  from_name: string;
  from_email: string;
  recipients: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  html_body: string | null;
  attachments: string;
  smtp_ciphertext: Buffer | null;
  worker_id: string | null;
  lease_until: number | null;
}

interface DeliveryRow {
  job_id: string;
  recipient_index: number;
  email: string;
  status: DeliveryStatus;
  message_id: string | null;
  error: string | null;
  attempts: number;
  updated_at: number;
}

export interface ClaimedJob extends Job {
  smtpCiphertext: Buffer;
}

const parseRecipients = (value: string): Recipient[] => JSON.parse(value) as Recipient[];
const parseAttachments = (value: string) => JSON.parse(value) as Job["attachments"];

function toDelivery(row: DeliveryRow): DeliveryRecord {
  return {
    recipientIndex: row.recipient_index,
    email: row.email,
    status: row.status,
    messageId: row.message_id,
    error: row.error,
    attempts: row.attempts,
  };
}

function rowToJob(row: JobRow, deliveries: DeliveryRecord[]): Job {
  return {
    id: row.id,
    status: row.status,
    scheduledAt: row.scheduled_at,
    createdAt: row.created_at,
    sentAt: row.sent_at,
    lastError: row.last_error,
    dailyLimit: row.daily_limit,
    fromName: row.from_name,
    fromEmail: row.from_email,
    recipients: parseRecipients(row.recipients),
    cc: JSON.parse(row.cc) as string[],
    bcc: JSON.parse(row.bcc) as string[],
    subject: row.subject,
    body: row.body,
    htmlBody: row.html_body,
    attachments: parseAttachments(row.attachments),
    deliveries,
  };
}

export function toResponse(job: Job) {
  return {
    id: job.id,
    status: job.status,
    scheduledAt: job.scheduledAt,
    createdAt: job.createdAt,
    sentAt: job.sentAt,
    lastError: job.lastError,
    deliveries: job.deliveries.map((delivery) => ({
      recipientIndex: delivery.recipientIndex,
      email: delivery.email,
      status: delivery.status,
      messageId: delivery.messageId,
      error: delivery.error,
      attempts: delivery.attempts,
    })),
  };
}

export class Store {
  private readonly db: Database.Database;

  constructor(path: string) {
    this.db = new Database(path);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.db.exec(SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  getJobByIdempotencyKey(key: string): Job | null {
    const row = this.db
      .prepare("SELECT * FROM jobs WHERE idempotency_key = ?")
      .get(key) as JobRow | undefined;
    if (!row) return null;
    return this.loadJob(row);
  }

  createJob(
    input: CreateScheduleInput,
    smtpCiphertext: Buffer,
    idempotencyKey: string,
    now: number,
    scheduledAtMs: number,
  ): string {
    const id = randomUUID();
    const insert = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO jobs (
            id, idempotency_key, status, scheduled_at, created_at, updated_at,
            daily_limit, from_name, from_email, recipients, cc, bcc, subject, body,
            html_body, attachments, smtp_ciphertext
          ) VALUES (?, ?, 'scheduled', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          idempotencyKey,
          scheduledAtMs,
          now,
          now,
          input.dailyLimit,
          input.from.name,
          input.from.email,
          JSON.stringify(input.recipients),
          JSON.stringify(input.cc),
          JSON.stringify(input.bcc),
          input.subject,
          input.body,
          input.htmlBody ?? null,
          JSON.stringify(input.attachments),
          smtpCiphertext,
        );
      const insertDelivery = this.db.prepare(
        `INSERT INTO deliveries (job_id, recipient_index, email, status, attempts, updated_at)
         VALUES (?, ?, ?, 'pending', 0, ?)`,
      );
      input.recipients.forEach((recipient, index) => insertDelivery.run(id, index, recipient.email, now));
    });
    insert();
    return id;
  }

  getJob(id: string): Job | null {
    const row = this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as JobRow | undefined;
    if (!row) return null;
    return this.loadJob(row);
  }

  listJobs(limit: number): Job[] {
    const rows = this.db
      .prepare("SELECT * FROM jobs ORDER BY scheduled_at DESC LIMIT ?")
      .all(limit) as JobRow[];
    return rows.map((row) => this.loadJob(row));
  }

  private loadJob(row: JobRow): Job {
    const deliveries = this.db
      .prepare("SELECT * FROM deliveries WHERE job_id = ? ORDER BY recipient_index ASC")
      .all(row.id) as DeliveryRow[];
    return rowToJob(row, deliveries.map(toDelivery));
  }

  cancelJob(id: string, now: number): "cancelled" | "sending" | "terminal" {
    const row = this.db.prepare("SELECT status FROM jobs WHERE id = ?").get(id) as { status: JobStatus } | undefined;
    if (!row) return "terminal";
    if (row.status === "sending") return "sending";
    if (row.status === "scheduled") {
      this.db
        .prepare(
          `UPDATE jobs
           SET status = 'cancelled', updated_at = ?, smtp_ciphertext = NULL, worker_id = NULL, lease_until = NULL
           WHERE id = ?`,
        )
        .run(now, id);
      return "cancelled";
    }
    return "terminal";
  }

  claimDueJobs(now: number, workerId: string, leaseUntil: number, limit: number): ClaimedJob[] {
    const claim = this.db.transaction(() => {
      const candidates = this.db
        .prepare(
          `SELECT id FROM jobs
           WHERE (status = 'scheduled' AND scheduled_at <= ?)
              OR (status = 'sending' AND lease_until IS NOT NULL AND lease_until < ?)
           ORDER BY scheduled_at ASC
           LIMIT ?`,
        )
        .all(now, now, limit) as { id: string }[];
      const claimed: ClaimedJob[] = [];
      for (const candidate of candidates) {
        const updated = this.db
          .prepare(
            `UPDATE jobs
             SET status = 'sending', worker_id = ?, lease_until = ?, updated_at = ?
             WHERE id = ?
               AND ((status = 'scheduled' AND scheduled_at <= ?)
                 OR (status = 'sending' AND lease_until IS NOT NULL AND lease_until < ?))`,
          )
          .run(workerId, leaseUntil, now, candidate.id, now, now);
        if (updated.changes !== 1) continue;
        const row = this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(candidate.id) as JobRow;
        const deliveries = this.db
          .prepare("SELECT * FROM deliveries WHERE job_id = ? ORDER BY recipient_index ASC")
          .all(candidate.id) as DeliveryRow[];
        if (!row.smtp_ciphertext) continue;
        claimed.push({ ...rowToJob(row, deliveries.map(toDelivery)), smtpCiphertext: row.smtp_ciphertext });
      }
      return claimed;
    });
    return claim();
  }

  recordAttempt(jobId: string, recipientIndex: number, now: number): void {
    this.db.prepare("INSERT INTO send_log (job_id, recipient_index, attempted_at) VALUES (?, ?, ?)").run(jobId, recipientIndex, now);
  }

  countAttemptsSince(sinceMs: number): number {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM send_log WHERE attempted_at >= ?").get(sinceMs) as { count: number };
    return row.count;
  }

  updateDelivery(
    jobId: string,
    recipientIndex: number,
    email: string,
    status: DeliveryStatus,
    messageId: string | null,
    error: string | null,
    attempts: number,
    now: number,
  ): void {
    this.db
      .prepare(
        `INSERT INTO deliveries (job_id, recipient_index, email, status, message_id, error, attempts, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(job_id, recipient_index) DO UPDATE SET
           email = excluded.email,
           status = excluded.status,
           message_id = excluded.message_id,
           error = excluded.error,
           attempts = excluded.attempts,
           updated_at = excluded.updated_at`,
      )
      .run(jobId, recipientIndex, email, status, messageId, error, attempts, now);
  }

  finalizeJob(jobId: string, status: JobStatus, sentAt: number | null, lastError: string | null, now: number): void {
    this.db
      .prepare(
        `UPDATE jobs
         SET status = ?, sent_at = COALESCE(?, sent_at), last_error = ?, updated_at = ?,
             worker_id = NULL, lease_until = NULL, smtp_ciphertext = NULL
         WHERE id = ?`,
      )
      .run(status, sentAt, lastError, now, jobId);
  }
}
