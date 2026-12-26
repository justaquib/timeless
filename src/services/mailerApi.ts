import { invoke, isTauri } from "@tauri-apps/api/core";
import type {
  GmailAuthAccount,
  GmailReplyFollowUpStatus,
  GmailReplyFetchResult,
  MailSendQuota,
  MailSendReceipt,
  MailAttachment,
  EmailCopyRecipients,
  PublicSmtpSettings,
  SentMailRecord,
  SmtpFormValues,
} from "../domain/mailer";
import { googleClientId, googleClientSecret } from "../config";

export function getSentMailHistory(localRecords: SentMailRecord[]) {
  return invoke<SentMailRecord[]>("get_sent_mail_history", { localRecords });
}

export function recoverGmailSentMail({
  clientId,
  clientSecret,
  fromEmail,
}: {
  clientId: string;
  clientSecret: string;
  fromEmail: string;
}) {
  return invoke<number>("recover_gmail_sent_mail", { clientId, clientSecret, fromEmail });
}

export async function getSmtpSettings() {
  return isTauri()
    ? invoke<PublicSmtpSettings | null>("get_smtp_settings")
    : null;
}

export function getMailSendQuota(dailyLimit: number) {
  return invoke<MailSendQuota | null>("get_mail_send_quota", { dailyLimit });
}

export function getGmailAuthAccount() {
  return invoke<GmailAuthAccount | null>("get_gmail_auth_account");
}

export function startGmailOAuth(state: string) {
  return invoke<number>("start_gmail_oauth", { state });
}

export function exchangeGmailOAuthCode({
  clientId,
  clientSecret,
  code,
  verifier,
  redirectUri,
}: {
  clientId: string;
  clientSecret: string;
  code: string;
  verifier: string;
  redirectUri: string;
}) {
  return invoke<GmailAuthAccount>("exchange_gmail_oauth_code", {
    clientId,
    clientSecret,
    code,
    verifier,
    redirectUri,
  });
}

export function disconnectGmail() {
  return invoke<void>("disconnect_gmail");
}

export function getGmailReplies({
  clientId,
  clientSecret,
  accountEmail,
  sentMessageIds,
  cacheScope,
  earliestSentAt,
  forceRefresh,
}: {
  clientId: string;
  clientSecret: string;
  accountEmail: string;
  sentMessageIds: string[];
  cacheScope: number;
  earliestSentAt: number;
  forceRefresh: boolean;
}) {
  return invoke<GmailReplyFetchResult>("get_gmail_replies", {
    clientId,
    clientSecret,
    accountEmail,
    sentMessageIds,
    cacheScope,
    earliestSentAt,
    forceRefresh,
  });
}

export function setGmailReplyStatus({
  accountEmail,
  threadId,
  status,
}: {
  accountEmail: string;
  threadId: string;
  status: GmailReplyFollowUpStatus | null;
}) {
  return invoke<void>("set_gmail_reply_status", {
    accountEmail,
    threadId,
    status,
  });
}

export function getGmailReplyAttachment({
  accountEmail,
  threadId,
  messageId,
  attachmentId,
}: {
  accountEmail: string;
  threadId: string;
  messageId: string;
  attachmentId: string;
}) {
  return invoke<number[]>("get_gmail_reply_attachment", {
    clientId: googleClientId,
    clientSecret: googleClientSecret,
    accountEmail,
    threadId,
    messageId,
    attachmentId,
  });
}

export function clearSavedGmailMail(accountEmail: string) {
  return invoke<void>("clear_saved_gmail_mail", { accountEmail });
}

export function deleteGmailReplyThread({
  accountEmail,
  threadId,
}: {
  accountEmail: string;
  threadId: string;
}) {
  return invoke<void>("delete_gmail_reply_thread", { accountEmail, threadId });
}

export function getGmailReplyCount({
  clientId,
  clientSecret,
  sentMessageIds,
  dayStart,
}: {
  clientId: string;
  clientSecret: string;
  sentMessageIds: string[];
  dayStart: number;
}) {
  return invoke<number>("get_gmail_reply_count", {
    clientId,
    clientSecret,
    sentMessageIds,
    dayStart,
  });
}

export function saveSmtpSettings(settings: SmtpFormValues) {
  return invoke<PublicSmtpSettings>("save_smtp_settings", { settings });
}

export function testSmtpConnection(settings: SmtpFormValues) {
  return invoke("test_smtp_connection", { settings });
}

export function sendEmail({
  dailyLimit,
  toEmail,
  toName,
  ccEmails,
  bccEmails,
  batchId,
  subject,
  body,
  htmlBody,
  attachments,
  inReplyTo,
  references = [],
}: EmailCopyRecipients & {
  dailyLimit: number;
  toEmail: string;
  toName: string;
  batchId: string;
  subject: string;
  body: string;
  htmlBody?: string;
  attachments: MailAttachment[];
  inReplyTo?: string;
  references?: string[];
}) {
  return invoke<MailSendReceipt>("send_email", {
    dailyLimit,
    toEmail,
    toName,
    ccEmails,
    bccEmails,
    batchId,
    subject,
    body,
    htmlBody: htmlBody ?? null,
    attachments,
    inReplyTo,
    references,
  });
}

export async function saveTemplateAttachment(file: File) {
  const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
  return invoke<MailAttachment>("save_template_attachment", {
    name: file.name,
    contentType: file.type || "application/octet-stream",
    bytes,
  });
}

export function deleteTemplateAttachment(id: string) {
  return invoke<void>("delete_template_attachment", { id });
}
