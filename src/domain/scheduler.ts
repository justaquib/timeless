export type ScheduledJobStatus =
  | "scheduled"
  | "sending"
  | "sent"
  | "partial"
  | "failed"
  | "cancelled";

export type ScheduleDeliveryStatus = "pending" | "sending" | "sent" | "failed" | "skipped";

export interface ScheduleDelivery {
  recipientIndex: number;
  email: string;
  status: ScheduleDeliveryStatus;
  messageId: string | null;
  error: string | null;
  attempts: number;
}

export interface ScheduledJob {
  id: string;
  status: ScheduledJobStatus;
  scheduledAt: number;
  createdAt: number;
  sentAt: number | null;
  lastError: string | null;
  deliveries: ScheduleDelivery[];
}

export interface ScheduleRecipient {
  name: string;
  email: string;
}

export interface ScheduleAttachment {
  id: string;
  name: string;
  contentType: string;
  size: number;
}

export interface ScheduleInput {
  recipients: ScheduleRecipient[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  attachments: ScheduleAttachment[];
  scheduledAt: string;
  dailyLimit: number;
  idempotencyKey: string;
}

export type SchedulerEvent =
  | { type: "job"; job: ScheduledJob }
  | { type: "snapshot"; jobs: ScheduledJob[] };

export interface SchedulerConfig {
  configured: boolean;
  url: string;
}