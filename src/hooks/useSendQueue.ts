import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { appendSignature, renderTokens } from "../domain/mailer";
import type { EmailCopyRecipients, MailAttachment, QueueItem, Recipient } from "../domain/mailer";
import { sendEmail } from "../services/mailerApi";
import { useMailerStore } from "../store/mailerStore";
import { usePreferencesStore } from "../store/preferencesStore";

interface SendQueueInput extends EmailCopyRecipients {
  recipients: Recipient[];
  dailyLimit: number;
  subject: string;
  body: string;
  htmlBody?: string;
  attachments: MailAttachment[];
  fromEmail: string;
  inReplyTo?: string;
  references?: string[];
}

export interface SendQueueResult {
  sent: number;
  failed: number;
  errors: string[];
  historySaveErrors: string[];
  stopped: boolean;
}

export function useSendQueue() {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [sending, setSending] = useState(false);
  const [signatureOverride, setSignatureOverride] = useState<boolean | null>(null);
  const stopRequested = useRef(false);
  const sendingRef = useRef(false);
  const emailSignature = usePreferencesStore((state) => state.emailSignature);
  const autoIncludeSignature = usePreferencesStore((state) => state.autoIncludeSignature);
  const signatureIncluded = signatureOverride ?? autoIncludeSignature;

  useEffect(() => {
    setSignatureOverride(null);
  }, [autoIncludeSignature]);

  const send = async ({
    recipients,
    dailyLimit,
    ccEmails,
    bccEmails,
    subject,
    body,
    htmlBody,
    attachments,
    fromEmail,
    inReplyTo,
    references,
  }: SendQueueInput): Promise<SendQueueResult> => {
    if (!isTauri()) throw new Error("Email sending is available in the Tauri desktop app.");
    if (sendingRef.current) throw new Error("A send sequence is already running.");
    if (recipients.length === 0 || recipients.length > 100) {
      throw new Error("Add between 1 and 100 contacts before sending.");
    }

    sendingRef.current = true;
    stopRequested.current = false;
    setSending(true);
    const batch = recipients.slice(0, 100);
    const batchId = crypto.randomUUID();
    setQueue(batch.map((recipient) => ({ recipient, status: "queued" })));
    let sent = 0;
    let failed = 0;
    const errors: string[] = [];
    const historySaveErrors: string[] = [];
    let stopped = false;

    try {
      for (let index = 0; index < batch.length; index += 1) {
        if (stopRequested.current) {
          stopped = true;
          break;
        }

        const recipient = batch[index];
        setQueue((items) =>
          items.map((item, itemIndex) =>
            itemIndex === index ? { ...item, status: "sending" } : item,
          ),
        );

        const personalizedSubject = renderTokens(subject, recipient);
        const personalizedBody = signatureIncluded
          ? appendSignature(
              renderTokens(body, recipient),
              renderTokens(emailSignature, recipient),
            )
          : renderTokens(body, recipient);
        try {
          const receipt = await sendEmail({
            dailyLimit,
            toEmail: recipient.email,
            toName: recipient.name,
            ccEmails,
            bccEmails,
            batchId,
            subject: personalizedSubject,
            body: personalizedBody,
            htmlBody: htmlBody
                ? signatureIncluded
                  ? `${htmlBody}<br><br>${emailSignature
                      .replace(/&/g, "&amp;")
                      .replace(/</g, "&lt;")
                      .replace(/>/g, "&gt;")
                      .replace(/\r?\n/g, "<br>")}`
                  : htmlBody
                : undefined,
            attachments,
            inReplyTo,
            references,
          });
          sent += 1;
          setQueue((items) =>
            items.map((item, itemIndex) =>
              itemIndex === index ? { ...item, status: "sent" } : item,
            ),
          );
          if (receipt.historySaveError) historySaveErrors.push(receipt.historySaveError);
          try {
            useMailerStore.getState().addSentMail({
              messageId: receipt.messageId,
              batchId,
              fromEmail,
              recipientEmail: recipient.email,
              recipientName: recipient.name,
              subject: personalizedSubject,
              sentAt: receipt.sentAt * 1_000,
              body: personalizedBody,
            });
          } catch (error) {
            historySaveErrors.push(error instanceof Error ? error.message : String(error));
          }
        } catch (error) {
          failed += 1;
          const errorMessage = error instanceof Error ? error.message : String(error);
          errors.push(errorMessage);
          setQueue((items) =>
            items.map((item, itemIndex) =>
              itemIndex === index
                ? { ...item, status: "failed", error: errorMessage }
                : item,
            ),
          );
        }

        if (index < batch.length - 1 && !stopRequested.current) {
          await new Promise<void>((resolve) => setTimeout(resolve, 3_000));
        }
      }

      stopped ||= stopRequested.current;
      return { sent, failed, errors, historySaveErrors, stopped };
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const stop = () => {
    stopRequested.current = true;
  };

  return {
    queue,
    sending,
    send,
    stop,
    signature: {
      text: emailSignature,
      included: signatureIncluded,
      automatic: autoIncludeSignature && signatureOverride === null,
      onToggle: () => setSignatureOverride(!signatureIncluded),
    },
  };
}
