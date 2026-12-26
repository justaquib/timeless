import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { mailQuotaBlockReason } from "../domain/mailLimits";
import {
  groupGmailFollowUps,
  groupGmailFollowUpsByBatch,
} from "../domain/gmailFollowUp";
import type { GmailFollowUpCategory } from "../domain/gmailFollowUp";
import type {
  GmailReplyAttachment,
  GmailReplyFollowUpStatus,
  GmailReplyThread,
  GmailThreadMessage,
  MailTemplate,
  SentMailRecord,
} from "../domain/mailer";
import {
  deleteGmailReplyThread,
  getGmailReplyAttachment,
} from "../services/mailerApi";
import type { useGmailReplies } from "../hooks/useGmailReplies";
import { useMailSendQuota, useSmtpSettings } from "../hooks/useSmtpSettings";
import { sentMailHistoryQueryKey } from "../hooks/useSentMailHistory";
import { useSendQueue } from "../hooks/useSendQueue";
import { usePreferencesStore } from "../store/preferencesStore";
import { RepliesView } from "./RepliesView";

export function RepliesContainer({
  gmailAccount,
  sentMail,
  repliesQuery,
  onConnect,
  onReconnect,
}: {
  gmailAccount?: string;
  sentMail: SentMailRecord[];
  repliesQuery: ReturnType<typeof useGmailReplies>;
  onConnect: () => void;
  onReconnect: () => void;
}) {
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [templatesSidebarOpen, setTemplatesSidebarOpen] = useState(false);
  const [threadViewModalOpen, setThreadViewModalOpen] = useState(false);
  const [expandedThread, setExpandedThread] = useState<GmailReplyThread | null>(null);
  const threads = repliesQuery.data?.threads ?? [];
  const followUpStatuses = repliesQuery.data?.followUpStatuses ?? {};
  const followUps = groupGmailFollowUps(threads, followUpStatuses);
  const [category, setCategory] = useState<GmailFollowUpCategory>("new");
  const visibleThreads = followUps[category];
  const visibleBatches = groupGmailFollowUpsByBatch(visibleThreads, sentMail);
  const selectedThread =
    visibleThreads.find((thread) => thread.id === selectedThreadId)
    ?? visibleThreads[0]
    ?? null;
  const { data: smtpSettings } = useSmtpSettings();
  const dailyLimits = usePreferencesStore((state) => state.dailyLimits);
  const dailyLimit = dailyLimits[smtpSettings?.providerFamily ?? "custom"];
  const mailQuotaQuery = useMailSendQuota(
    smtpSettings?.providerFamily,
    smtpSettings?.username,
    dailyLimit,
  );
  const { send, sending, signature } = useSendQueue();
  const queryClient = useQueryClient();

  const sendReply = async (thread: GmailReplyThread, body: string) => {
    if (!smtpSettings) {
      toast.error("Configure your SMTP account before sending a reply.");
      return false;
    }
    if (!thread.replyToMessageId) {
      toast.error("Gmail did not provide the message ID needed to reply in this thread.");
      return false;
    }
    const blockReason = mailQuotaBlockReason(mailQuotaQuery.data, mailQuotaQuery.error, 1);
    if (blockReason) {
      toast.error(blockReason);
      return false;
    }

    try {
      const subject = thread.subject.trim();
      const result = await send({
        recipients: [{
          id: thread.id,
          name: thread.replyToName,
          email: thread.replyToEmail,
        }],
        dailyLimit,
        ccEmails: [],
        bccEmails: [],
        subject: subject ? (/^re:/i.test(subject) ? subject : `Re: ${subject}`) : "Re:",
        body,
        attachments: [],
        fromEmail: smtpSettings.fromEmail,
        inReplyTo: thread.replyToMessageId,
        references: thread.references,
      });
      if (result.failed) {
        toast.error(result.errors[0] ?? "The reply could not be sent.");
        return false;
      }
      if (result.historySaveErrors.length) {
        toast.warning(`Reply sent, but it could not be saved to local history: ${result.historySaveErrors[0]}`);
      } else {
        toast.success("Reply sent in the conversation.");
      }
      return result.sent === 1;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      void queryClient.invalidateQueries({ queryKey: ["mail-send-quota"] });
      void queryClient.invalidateQueries({ queryKey: sentMailHistoryQueryKey });
      if (gmailAccount) {
        void queryClient.invalidateQueries({ queryKey: ["gmail-replies", gmailAccount] });
        void queryClient.invalidateQueries({ queryKey: ["gmail-reply-count", gmailAccount] });
      }
    }
  };

  const downloadAttachment = async (
    thread: GmailReplyThread,
    message: GmailThreadMessage,
    attachment: GmailReplyAttachment,
  ) => {
    if (!gmailAccount) return;
    try {
      const bytes = await getGmailReplyAttachment({
        accountEmail: gmailAccount,
        threadId: thread.id,
        messageId: message.id,
        attachmentId: attachment.id,
      });
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(bytes)], { type: attachment.contentType }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = attachment.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) {
      toast.error(`Could not download ${attachment.name}: ${String(error)}`);
    }
  };

  const deleteThread = async (threadId: string) => {
    if (!gmailAccount || !window.confirm("Delete this conversation?")) {
      return;
    }
    try {
      await deleteGmailReplyThread({ accountEmail: gmailAccount, threadId });
      toast.success("Conversation deleted.");
      setSelectedThreadId(null);
      setReplyDraft("");
      void repliesQuery.refetch();
    } catch (error) {
      toast.error(`Could not delete conversation: ${String(error)}`);
    }
  };

  const updateFollowUpStatus = async (
    threadId: string,
    status: GmailReplyFollowUpStatus | null,
  ) => {
    try {
      await repliesQuery.updateFollowUpStatus(threadId, status);
      if (category !== "all") {
        setSelectedThreadId(null);
        setReplyDraft("");
      }
    } catch (error) {
      toast.error(`Could not update Follow up status: ${String(error)}`);
    }
  };

  const insertTemplate = (template: MailTemplate) => {
    setReplyDraft(template.body);
    setTemplatesSidebarOpen(false);
  };
  return (
    <RepliesView
      connected={Boolean(gmailAccount)}
      draft={replyDraft}
      error={
        repliesQuery.error
          ? String(repliesQuery.error)
          : repliesQuery.data?.cacheWarning ?? null
      }
      loading={repliesQuery.isLoading}
      onConnect={onConnect}
      onDraftChange={setReplyDraft}
      onDownloadAttachment={(thread, message, attachment) =>
        void downloadAttachment(thread, message, attachment)
      }
      onReconnect={onReconnect}
      onSelectThread={(threadId) => {
        setSelectedThreadId(threadId);
        setReplyDraft("");
      }}
      onUpdateFollowUpStatus={updateFollowUpStatus}
      onSendReply={sendReply}
      replySending={sending}
      selectedThread={selectedThread}
      signature={signature}
      smtpFromEmail={smtpSettings?.fromEmail}
      smtpReady={Boolean(smtpSettings)}
      refreshing={repliesQuery.isFetching}
      onRefresh={() => void repliesQuery.refresh()}
      categories={followUps}
      batches={visibleBatches}
      category={category}
      selectedThreadStatus={selectedThread ? followUpStatuses[selectedThread.id] : undefined}
      templatesSidebarOpen={templatesSidebarOpen}
      setTemplatesSidebarOpen={setTemplatesSidebarOpen}
      onInsertTemplate={insertTemplate}
      onCategoryChange={(nextCategory) => {
        setCategory(nextCategory);
        setSelectedThreadId(null);
        setReplyDraft("");
      }}
      threadViewModalOpen={threadViewModalOpen}
      setThreadViewModalOpen={setThreadViewModalOpen}
      expandedThread={expandedThread}
      setExpandedThread={setExpandedThread}
      deleteThread={deleteThread}
      threads={visibleThreads}
    />
  );
}
