import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import type { AttachmentInput, Recipient, SmtpSettingsInput } from "./types";

export function renderTokens(value: string, recipient: Recipient): string {
  return value
    .replace(/\{\{\s*name\s*\}\}/gi, recipient.name || "there")
    .replace(/\{\{\s*email\s*\}\}/gi, recipient.email || "client@example.com");
}

export function createTransport(smtp: SmtpSettingsInput): Transporter {
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.security === "ssl",
    auth: { user: smtp.username, pass: smtp.password },
  });
}

export interface SendMessageParams {
  from: { name: string; email: string };
  to: Recipient;
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  htmlBody?: string;
  attachments: AttachmentInput[];
}

export async function sendMessage(
  transport: Transporter,
  params: SendMessageParams,
): Promise<string> {
  const info = await transport.sendMail({
    from: params.from.name ? `"${params.from.name}" <${params.from.email}>` : params.from.email,
    to: params.to.email,
    cc: params.cc.length > 0 ? params.cc : undefined,
    bcc: params.bcc.length > 0 ? params.bcc : undefined,
    subject: renderTokens(params.subject, params.to),
    text: renderTokens(params.body, params.to),
    html: params.htmlBody ? renderTokens(params.htmlBody, params.to) : undefined,
    attachments: params.attachments.map((attachment) => ({
      filename: attachment.name,
      content: Buffer.from(attachment.data, "base64"),
      contentType: attachment.contentType,
    })),
  });
  return info.messageId ?? "";
}
