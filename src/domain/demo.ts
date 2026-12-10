import type { PublicSmtpSettings, SentMailRecord } from "./mailer";

export const demoSmtpSettings: PublicSmtpSettings = {
  host: "smtp.demo.invalid",
  port: 587,
  security: "starttls",
  username: "hello@timeless.example",
  fromName: "Timeless Studio",
  fromEmail: "hello@timeless.example",
  gmailAccountType: "personal",
  providerFamily: "custom",
};

export function createDemoSentMail(now = Date.now()): SentMailRecord[] {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const elapsedToday = now - today.getTime();

  return [
    {
      messageId: "demo-message-1",
      fromEmail: demoSmtpSettings.fromEmail,
      recipientEmail: "alex@example.com",
      recipientName: "Alex Morgan",
      subject: "A quick hello, Alex",
      sentAt: today.getTime() + elapsedToday * 0.75,
    },
    {
      messageId: "demo-message-2",
      fromEmail: demoSmtpSettings.fromEmail,
      recipientEmail: "jordan@example.com",
      recipientName: "Jordan Lee",
      subject: "Product update",
      sentAt: today.getTime() + elapsedToday * 0.5,
    },
    {
      messageId: "demo-message-3",
      fromEmail: demoSmtpSettings.fromEmail,
      recipientEmail: "sam@example.com",
      recipientName: "Sam Rivera",
      subject: "A quick hello, Sam",
      sentAt: today.getTime() + elapsedToday * 0.25,
    },
  ];
}
