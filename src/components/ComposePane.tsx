import { useCallback, useState } from "react";
import { AiCustomizeModal } from "./AiCustomizeModal";
import { ComposeView } from "./ComposeView";
import { ScheduleEmailDialog } from "./ScheduleEmailDialog";
import type {
  MailAttachment,
  MailSendQuota,
  PublicSmtpSettings,
  QueueItem,
  Recipient,
} from "../domain/mailer";
import { parseEmailAddressList } from "../domain/mailer";
import type { MailTemplate } from "../domain/mailer";
import type { ScheduledJob } from "../domain/scheduler";
import { toast } from "react-toastify";
import type { ScheduleInput } from "../domain/scheduler";

export function ComposePane({
  activeDailyLimit,
  audienceCount,
  attachments,
  bcc,
  body,
  cc,
  demoMode,
  mailQuota,
  onGoToAudience,
  onGoToTemplates,
  onOpenRecipientPicker,
  onRemoveRecipient,
  onRequestSend,
  onSaveDraft,
  onStop,
  onOpenSettings,
  queue,
  recipients,
  schedulerEnabled,
  scheduledJobs,
  schedule,
  cancel,
  selectedTemplateId,
  setSelectedTemplateId,
  setDraftBcc,
  setDraftBody,
  setDraftCc,
  setDraftSubject,
  sending,
  smtpSettings,
  signature,
  subject,
  templates,
}: {
  activeDailyLimit: number;
  audienceCount: number;
  attachments: MailAttachment[];
  bcc: string;
  body: string;
  cc: string;
  demoMode: boolean;
  mailQuota?: MailSendQuota | null;
  onGoToAudience: () => void;
  onGoToTemplates: () => void;
  onOpenRecipientPicker: () => void;
  onRemoveRecipient: (id: string) => void;
  onRequestSend: () => void;
  onSaveDraft: () => void;
  onStop: () => void;
  onOpenSettings: () => void;
  queue: QueueItem[];
  recipients: Recipient[];
  schedulerEnabled: boolean;
  scheduledJobs: ScheduledJob[];
  schedule: (input: ScheduleInput) => Promise<ScheduledJob>;
  cancel: (id: string) => Promise<void>;
  selectedTemplateId: string;
  setSelectedTemplateId: (id: string) => void;
  setDraftBcc: (value: string) => void;
  setDraftBody: (value: string) => void;
  setDraftCc: (value: string) => void;
  setDraftSubject: (value: string) => void;
  sending: boolean;
  smtpSettings?: PublicSmtpSettings | null;
  signature: {
    text: string;
    included: boolean;
    automatic: boolean;
    onToggle: () => void;
  };
  subject: string;
  templates: MailTemplate[];
}) {
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduleSubmitting, setScheduleSubmitting] = useState(false);
  const [aiCustomizeOpen, setAiCustomizeOpen] = useState(false);

  const handleScheduleConfirm = useCallback(
    async (scheduledAtIso: string) => {
      setScheduleSubmitting(true);
      setScheduleError(null);
      try {
        const ccEmails = parseEmailAddressList(cc, "CC");
        const bccEmails = parseEmailAddressList(bcc, "BCC");
        await schedule({
          recipients: recipients.map(({ name, email }) => ({ name, email })),
          cc: ccEmails,
          bcc: bccEmails,
          subject,
          body,
          attachments,
          scheduledAt: scheduledAtIso,
          dailyLimit: activeDailyLimit,
          idempotencyKey: crypto.randomUUID(),
        });
        setScheduleOpen(false);
        toast.success("Email scheduled. It will be sent even if Timeless is closed.");
      } catch (error) {
        setScheduleError(error instanceof Error ? error.message : String(error));
      } finally {
        setScheduleSubmitting(false);
      }
    },
    [schedule, cc, bcc, recipients, subject, body, attachments, activeDailyLimit],
  );

  const handleCancelSchedule = useCallback(
    (id: string) => {
      void cancel(id).catch((error) => {
        toast.error(error instanceof Error ? error.message : String(error));
      });
    },
    [cancel],
  );

  return (
    <>
      <ComposeView
        audienceCount={audienceCount}
        bcc={bcc}
        body={body}
        cc={cc}
        demoMode={demoMode}
        attachments={attachments}
        mailQuota={mailQuota}
        onCancelSchedule={handleCancelSchedule}
        onGoToAudience={onGoToAudience}
        onGoToTemplates={onGoToTemplates}
        onOpenRecipientPicker={onOpenRecipientPicker}
        onRemoveRecipient={onRemoveRecipient}
        onRequestSend={onRequestSend}
        onSaveDraft={onSaveDraft}
        onOpenAiCustomize={() => setAiCustomizeOpen(true)}
        onSchedule={() => setScheduleOpen(true)}
        onStop={onStop}
        schedulerEnabled={schedulerEnabled}
        scheduledJobs={scheduledJobs}
        queue={queue}
        recipients={recipients}
        sending={sending}
        smtpSettings={smtpSettings}
        signature={signature}
        subject={subject}
        setBcc={setDraftBcc}
        selectedTemplateId={selectedTemplateId}
        setCc={setDraftCc}
        setBody={setDraftBody}
        setSelectedTemplateId={setSelectedTemplateId}
        setSubject={setDraftSubject}
        templates={templates}
      />
      <AiCustomizeModal
        open={aiCustomizeOpen}
        context={{
          body,
          recipientEmail: recipients[0]?.email ?? "",
          recipientName: recipients[0]?.name ?? "",
          subject,
        }}
        onApply={setDraftBody}
        onClose={() => setAiCustomizeOpen(false)}
        onOpenSettings={onOpenSettings}
      />
      <ScheduleEmailDialog
        error={scheduleError}
        onClose={() => {
          if (scheduleSubmitting) return;
          setScheduleOpen(false);
          setScheduleError(null);
        }}
        onConfirm={handleScheduleConfirm}
        open={scheduleOpen}
        submitting={scheduleSubmitting}
      />
    </>
  );
}