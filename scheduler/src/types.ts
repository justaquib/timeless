export type JobStatus = "scheduled" | "sending" | "sent" | "partial" | "failed" | "cancelled";
export type DeliveryStatus = "pending" | "sending" | "sent" | "failed" | "skipped";

export interface Recipient {
  name: string;
  email: string;
}

export interface AttachmentInput {
  name: string;
  contentType: string;
  size: number;
  data: string;
}

export interface SmtpSettingsInput {
  host: string;
  port: number;
  security: "starttls" | "ssl";
  username: string;
  password: string;
}

export interface CreateScheduleInput {
  recipients: Recipient[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  htmlBody?: string;
  attachments: AttachmentInput[];
  scheduledAt: string;
  from: { name: string; email: string };
  smtp: SmtpSettingsInput;
  dailyLimit: number;
}

export interface DeliveryRecord {
  recipientIndex: number;
  email: string;
  status: DeliveryStatus;
  messageId: string | null;
  error: string | null;
  attempts: number;
}

export interface Job {
  id: string;
  status: JobStatus;
  scheduledAt: number;
  createdAt: number;
  sentAt: number | null;
  lastError: string | null;
  dailyLimit: number;
  fromName: string;
  fromEmail: string;
  recipients: Recipient[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  htmlBody: string | null;
  attachments: AttachmentInput[];
  deliveries: DeliveryRecord[];
}

export interface ScheduledJobResponse {
  id: string;
  status: JobStatus;
  scheduledAt: number;
  createdAt: number;
  sentAt: number | null;
  lastError: string | null;
  deliveries: DeliveryRecord[];
}
