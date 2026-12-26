import type { AttachmentInput, CreateScheduleInput, Recipient } from "./types";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_SUBJECT = 500;
const MAX_BODY = 1_000_000;
const MAX_CC_BCC = 100;

export type ValidationResult =
  | { ok: true; value: CreateScheduleInput }
  | { ok: false; error: string };

function isEmail(value: unknown): value is string {
  return typeof value === "string" && EMAIL_PATTERN.test(value);
}

function parseAddressList(value: unknown): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const addresses = value.map((item) => (typeof item === "string" ? item.trim() : ""));
  if (addresses.some((item) => !isEmail(item))) return null;
  if (addresses.length > MAX_CC_BCC) return null;
  return addresses;
}

function parseRecipients(value: unknown, max: number): Recipient[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) return null;
  const recipients: Recipient[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const record = item as Record<string, unknown>;
    if (!isEmail(record.email)) return null;
    recipients.push({
      name: typeof record.name === "string" ? record.name.trim() : "",
      email: record.email,
    });
  }
  return recipients;
}

function parseAttachments(value: unknown, maxTotal: number): AttachmentInput[] | null {
  if (!Array.isArray(value)) return null;
  const attachments: AttachmentInput[] = [];
  let total = 0;
  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const record = item as Record<string, unknown>;
    if (typeof record.name !== "string" || typeof record.contentType !== "string") return null;
    if (typeof record.size !== "number" || !Number.isFinite(record.size) || record.size <= 0) return null;
    if (typeof record.data !== "string") return null;
    const bytes = Buffer.from(record.data, "base64").length;
    if (bytes !== record.size) return null;
    total += bytes;
    if (total > maxTotal) return null;
    attachments.push({
      name: record.name,
      contentType: record.contentType,
      size: record.size,
      data: record.data,
    });
  }
  return attachments;
}

export function validateCreateSchedule(
  body: unknown,
  maxRecipients: number,
  maxAttachmentBytes: number,
): ValidationResult {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const input = body as Record<string, unknown>;

  const recipients = parseRecipients(input.recipients, maxRecipients);
  if (!recipients) return { ok: false, error: "Provide between 1 and the configured number of valid recipients." };

  const cc = parseAddressList(input.cc);
  const bcc = parseAddressList(input.bcc);
  if (!cc || !bcc) return { ok: false, error: "Cc and Bcc must be valid email address lists." };

  if (typeof input.subject !== "string" || input.subject.trim().length === 0) {
    return { ok: false, error: "Subject is required." };
  }
  if (input.subject.length > MAX_SUBJECT) return { ok: false, error: `Subject must be at most ${MAX_SUBJECT} characters.` };
  if (typeof input.body !== "string" || input.body.trim().length === 0) {
    return { ok: false, error: "Message body is required." };
  }
  if (input.body.length > MAX_BODY) return { ok: false, error: `Message body must be at most ${MAX_BODY} characters.` };
  if (input.htmlBody !== undefined && typeof input.htmlBody !== "string") {
    return { ok: false, error: "htmlBody must be a string when provided." };
  }

  const attachments = parseAttachments(input.attachments ?? [], maxAttachmentBytes);
  if (!attachments) return { ok: false, error: "Attachments are invalid or exceed the size limit." };

  if (typeof input.scheduledAt !== "string") return { ok: false, error: "scheduledAt must be an ISO 8601 date string." };
  const scheduledAtMs = Date.parse(input.scheduledAt);
  if (!Number.isFinite(scheduledAtMs)) return { ok: false, error: "scheduledAt is not a valid date." };
  const now = Date.now();
  if (scheduledAtMs < now - 5_000) return { ok: false, error: "scheduledAt must be in the future." };

  const from = input.from;
  if (typeof from !== "object" || from === null) return { ok: false, error: "from is required." };
  const fromRecord = from as Record<string, unknown>;
  if (!isEmail(fromRecord.email)) return { ok: false, error: "from.email must be a valid email address." };
  const fromName = typeof fromRecord.name === "string" ? fromRecord.name.trim() : "";

  const smtp = input.smtp;
  if (typeof smtp !== "object" || smtp === null) return { ok: false, error: "smtp settings are required." };
  const smtpRecord = smtp as Record<string, unknown>;
  if (typeof smtpRecord.host !== "string" || smtpRecord.host.trim().length === 0) {
    return { ok: false, error: "smtp.host is required." };
  }
  if (typeof smtpRecord.port !== "number" || !Number.isInteger(smtpRecord.port) || smtpRecord.port < 1 || smtpRecord.port > 65535) {
    return { ok: false, error: "smtp.port must be between 1 and 65535." };
  }
  if (smtpRecord.security !== "starttls" && smtpRecord.security !== "ssl") {
    return { ok: false, error: "smtp.security must be starttls or ssl." };
  }
  if (typeof smtpRecord.username !== "string" || smtpRecord.username.trim().length === 0) {
    return { ok: false, error: "smtp.username is required." };
  }
  if (typeof smtpRecord.password !== "string" || smtpRecord.password.length === 0) {
    return { ok: false, error: "smtp.password is required." };
  }

  const dailyLimit = input.dailyLimit;
  if (typeof dailyLimit !== "number" || !Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 100_000) {
    return { ok: false, error: "dailyLimit must be a positive integer." };
  }

  return {
    ok: true,
    value: {
      recipients,
      cc,
      bcc,
      subject: input.subject.trim(),
      body: input.body,
      htmlBody: input.htmlBody as string | undefined,
      attachments,
      scheduledAt: input.scheduledAt,
      from: { name: fromName, email: fromRecord.email },
      smtp: {
        host: smtpRecord.host.trim(),
        port: smtpRecord.port,
        security: smtpRecord.security,
        username: smtpRecord.username.trim(),
        password: smtpRecord.password,
      },
      dailyLimit,
    },
  };
}
