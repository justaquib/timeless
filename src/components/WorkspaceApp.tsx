import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import { Settings, ShieldCheck } from "lucide-react";
import { toast } from "react-toastify";
import { useMailerStore } from "../store/mailerStore";
import { usePreferencesStore } from "../store/preferencesStore";
import { countSuccessfulSends, parseEmailAddressList } from "../domain/mailer";
import { mailQuotaBlockReason } from "../domain/mailLimits";
import type { EmailCopyRecipients, QueueItem, SentPeriod } from "../domain/mailer";
import { createDemoSentMail, demoSmtpSettings } from "../domain/demo";
import { sectionDetails } from "../domain/workspace";
import type { Section } from "../domain/workspace";
import { ActivityView } from "./ActivityView";
import { AudienceView } from "./AudienceView";
import { ComposeView } from "./ComposeView";
import { DashboardContainer } from "./DashboardContainer";
import { Sidebar } from "./Sidebar";
import { TemplatesView } from "./TemplatesView";
import { RepliesContainer } from "./RepliesContainer";
import { WorkspaceModals } from "./WorkspaceModals";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { PreferencesContainer } from "./PreferencesContainer";
import { WebScraperContainer } from "./WebScraperContainer";
import { TasksContainer } from "./TasksContainer";
import { VaultContainer } from "./VaultContainer";
import { useGmailReplies } from "../hooks/useGmailReplies";
import { sentMailHistoryQueryKey, useSentMailHistory } from "../hooks/useSentMailHistory";
import { useSendQueue } from "../hooks/useSendQueue";
import { useMailSendQuota, useSmtpSettings } from "../hooks/useSmtpSettings";
import { useRecipientSelection } from "../hooks/useRecipientSelection";

export function WorkspaceApp({
  demoMode,
  gmailAccount,
  gmailName,
  gmailPicture,
  onSignOut,
  onConnectGmail,
}: {
  demoMode: boolean;
  gmailAccount?: string;
  gmailName?: string | null;
  gmailPicture?: string | null;
  onSignOut: () => void;
  onConnectGmail: () => void;
}) {
  const [draftCc, setDraftCc] = useState("");
  const [draftBcc, setDraftBcc] = useState("");
  const [copyRecipients, setCopyRecipients] = useState<EmailCopyRecipients>({
    ccEmails: [],
    bccEmails: [],
  });
  const [sentPeriod, setSentPeriod] = useState<SentPeriod>("today");
  const [activeSection, setActiveSection] = useState<Section>("dashboard");
  const [followUpVisited, setFollowUpVisited] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [demoQueue, setDemoQueue] = useState<QueueItem[]>([]);
  const [demoSentMail] = useState(createDemoSentMail);
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    () => useMailerStore.getState().templates[0]?.id ?? "",
  );
  const [draftSubject, setDraftSubject] = useState(
    () => useMailerStore.getState().templates[0]?.subject ?? "",
  );
  const [draftBody, setDraftBody] = useState(
    () => useMailerStore.getState().templates[0]?.body ?? "",
  );
  const { queue, sending, send, stop, signature } = useSendQueue();
  const templates = useMailerStore((state) => state.templates);
  const addTemplate = useMailerStore((state) => state.addTemplate);
  const updateTemplate = useMailerStore((state) => state.updateTemplate);
  const { data: storedSmtpSettings } = useSmtpSettings();
  const smtpSettings = demoMode ? demoSmtpSettings : storedSmtpSettings;
  const { sentMail, canRecover, recovering, recover } = useSentMailHistory(gmailAccount, smtpSettings);
  const visibleSentMail = demoMode ? demoSentMail : sentMail;
  const repliesQuery = useGmailReplies(
    gmailAccount,
    sentMail,
    Boolean(gmailAccount) && (activeSection === "follow-up" || followUpVisited),
  );
  const dailyLimits = usePreferencesStore((state) => state.dailyLimits);
  const activeDailyLimit = dailyLimits[smtpSettings?.providerFamily ?? "custom"];
  const { data: mailQuota, error: mailQuotaError, resetInSeconds } = useMailSendQuota(
    smtpSettings?.providerFamily,
    smtpSettings?.username,
    activeDailyLimit,
  );
  const queryClient = useQueryClient();
  const { audience, recipients, selectedIds, pickerOpen, openPicker, closePicker,
    toggleRecipient, removeRecipient, clearSelection } = useRecipientSelection();
  const activeRecipients = recipients;
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId);
  const deliveryRecipientCount = (copies: EmailCopyRecipients) =>
    activeRecipients.length * (1 + copies.ccEmails.length + copies.bccEmails.length);

  useEffect(() => {
    if (activeSection === "follow-up") setFollowUpVisited(true);
  }, [activeSection]);

  useEffect(() => {
    if (!templates.length) {
      setSelectedTemplateId("");
      setDraftSubject("");
      setDraftBody("");
      return;
    }
    if (selectedTemplateId && !templates.some((template) => template.id === selectedTemplateId)) {
      const firstTemplate = templates[0];
      setSelectedTemplateId(firstTemplate.id);
      setDraftSubject(firstTemplate.subject);
      setDraftBody(firstTemplate.body);
    }
  }, [templates, selectedTemplateId]);

  const selectTemplate = (id: string) => {
    if (demoMode) setDemoQueue([]);
    setSelectedTemplateId(id);
    const template = templates.find((item) => item.id === id);
    setDraftSubject(template?.subject ?? "");
    setDraftBody(template?.body ?? "");
  };

  const removeActiveRecipient = (id: string) => {
    if (demoMode) setDemoQueue([]);
    removeRecipient(id);
  };

  const toggleActiveRecipient = (id: string) => {
    if (demoMode) setDemoQueue([]);
    toggleRecipient(id);
  };

  const beginSending = async () => {
    if (demoMode) {
      toast.info("Sending is disabled in this demo preview.");
      return;
    }
    setConfirmOpen(false);
    if (!smtpSettings) {
      toast.error("Configure your SMTP account before sending.");
      setSettingsOpen(true);
      return;
    }
    if (!canStartMailSequence(deliveryRecipientCount(copyRecipients))) return;
    try {
      const result = await send({
        recipients: activeRecipients,
        dailyLimit: activeDailyLimit,
        ccEmails: copyRecipients.ccEmails,
        bccEmails: copyRecipients.bccEmails,
        subject: draftSubject,
        body: draftBody,
        attachments: selectedTemplate?.attachments ?? [],
        fromEmail: smtpSettings.fromEmail,
      });
      const summary = `${result.sent} sent${result.failed ? `, ${result.failed} failed` : ""}${result.stopped ? ", sequence stopped" : ""}.`;
      if (result.failed || result.historySaveErrors.length) {
        const historyWarning = result.historySaveErrors.length
          ? ` ${result.historySaveErrors.length} sent message(s) could not be saved to local history: ${result.historySaveErrors[0]}`
          : "";
        toast.warning(`${summary}${historyWarning}`);
      }
      else toast.success(summary);
    } catch (error) {
      toast.error(String(error));
    } finally {
      if (isTauri()) {
        void queryClient.invalidateQueries({ queryKey: ["mail-send-quota"] });
      }
      if (gmailAccount) {
        void queryClient.invalidateQueries({
          queryKey: ["gmail-reply-count", gmailAccount],
        });
        void queryClient.invalidateQueries({ queryKey: ["gmail-replies", gmailAccount] });
      }
      if (isTauri()) {
        void queryClient.invalidateQueries({ queryKey: sentMailHistoryQueryKey });
      }
    }
  };

  const canStartMailSequence = (recipientCount: number) => {
    const reason = mailQuotaBlockReason(mailQuota, mailQuotaError, recipientCount);
    if (reason) toast.error(reason);
    return reason === null;
  };

  const requestSend = () => {
    if (demoMode) {
      toast.info("Sending is disabled in this demo preview.");
      return;
    }
    if (!smtpSettings) {
      toast.info("Connect an SMTP account to send your email.");
      setSettingsOpen(true);
      return;
    }
    try {
      const nextCopyRecipients = {
        ccEmails: parseEmailAddressList(draftCc, "CC"),
        bccEmails: parseEmailAddressList(draftBcc, "BCC"),
      };
      if (canStartMailSequence(deliveryRecipientCount(nextCopyRecipients))) {
        setCopyRecipients(nextCopyRecipients);
        setConfirmOpen(true);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const stopSending = () => {
    stop();
    toast.info("The sequence will stop after the current email.");
  };

  const simulateDemoBatch = () => {
    if (!demoMode) return;
    setDemoQueue(activeRecipients.map((recipient) => ({ recipient, status: "sent" as const })));
    toast.info(`Prepared ${activeRecipients.length} personalized demo messages. No email was sent.`);
  };

  const saveFromCompose = () => {
    if (!draftSubject.trim() || !draftBody.trim()) {
      toast.error("Add a subject and message before saving a template.");
      return;
    }
    if (selectedTemplate) {
      updateTemplate({ ...selectedTemplate, subject: draftSubject, body: draftBody });
      toast.success("Template updated.");
      return;
    }
    const id = addTemplate({ name: "New email", subject: draftSubject, body: draftBody });
    setSelectedTemplateId(id);
    toast.success("Template saved.");
  };

  const sentCount = countSuccessfulSends(visibleSentMail, sentPeriod);
  const appearance = usePreferencesStore((state) => state.appearance);

  return (
    <div className={`workspace-theme ${appearance}-theme min-h-screen bg-[#0a0a0a] text-slate-800`}>
      <Sidebar
        activeSection={activeSection}
        connected={Boolean(smtpSettings)}
        gmailAccount={gmailAccount}
        gmailName={gmailName}
        gmailPicture={gmailPicture}
        demoMode={demoMode}
        demoSentCount={demoMode ? demoSentMail.length : undefined}
        onNavigate={setActiveSection}
        onOpenSettings={() => {
          if (!sending && !demoMode) setSettingsOpen(true);
        }}
      />
      <div className="ml-[220px] min-h-screen min-w-0">
        <WorkspaceHeader
          canConnectGmail={isTauri()}
          demoMode={demoMode}
          gmailAccount={gmailAccount}
          onConnectGmail={onConnectGmail}
          onSignOut={onSignOut}
          smtpSettings={smtpSettings}
        />

        <main className="mx-auto max-w-[1500px] px-4 py-5 pb-24 sm:px-6 lg:px-7">
          {demoMode && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900" role="status">
              <strong className="font-bold tracking-wide">DEMO MODE · SIMULATED ACCOUNT</strong>
              <span>Sample contacts and activity only. Email delivery is disabled.</span>
            </div>
          )}
          {activeSection !== "tasks" && activeSection !== "vault" && (
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">{sectionDetails[activeSection].title}</h1>
                <p className="mt-1 text-xs text-slate-500">{sectionDetails[activeSection].description}</p>
              </div>
              {activeSection === "compose" && (
                <button
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-600 shadow-sm hover:border-gray-300 hover:text-gray-900"
                  disabled={sending || demoMode}
                  onClick={() => setSettingsOpen(true)}
                  type="button"
                >
                  <Settings size={15} /> {demoMode ? "Demo account" : smtpSettings ? "Mail settings" : "Connect mail"}
                </button>
              )}
            </div>
          )}

          {activeSection === "dashboard" && (
            <DashboardContainer
              gmailAccount={gmailAccount}
              onCompose={() => setActiveSection("compose")}
              onReconnectGmail={onSignOut}
              onViewReplies={() => setActiveSection("follow-up")}
              onSentPeriodChange={setSentPeriod}
              onViewSent={() => setActiveSection("activity")}
              demoMode={demoMode}
              recentSent={visibleSentMail}
              sentCount={sentCount}
              sentPeriod={sentPeriod}
            />
          )}
          {activeSection === "follow-up" && (
            <RepliesContainer
              gmailAccount={gmailAccount}
              sentMail={sentMail}
              onConnect={onConnectGmail}
              onReconnect={onSignOut}
              repliesQuery={repliesQuery}
            />
          )}
          {activeSection === "compose" && (
            <ComposeView
              audienceCount={audience.length}
              bcc={draftBcc}
              body={draftBody}
              demoMode={demoMode}
              cc={draftCc}
              onOpenRecipientPicker={openPicker}
              onRemoveRecipient={removeActiveRecipient}
              onGoToAudience={() => setActiveSection("audience")}
              onGoToTemplates={() => setActiveSection("templates")}
              onRequestSend={demoMode ? simulateDemoBatch : requestSend}
              onSaveDraft={saveFromCompose}
              onStop={stopSending}
              queue={demoMode ? demoQueue : queue} signature={signature}
              attachments={selectedTemplate?.attachments ?? []}
              recipients={activeRecipients}
              setBcc={setDraftBcc}
              selectedTemplateId={selectedTemplateId}
              setCc={setDraftCc}
              sending={sending}
              setBody={setDraftBody}
              setSelectedTemplateId={selectTemplate}
              setSubject={setDraftSubject}
              smtpSettings={smtpSettings}
              mailQuota={mailQuota && { ...mailQuota, resetInSeconds }}
              subject={draftSubject}
              templates={templates}
            />
          )}
          {activeSection === "templates" && (
            <TemplatesView
              selectedTemplateId={selectedTemplateId}
              setSelectedTemplateId={selectTemplate}
              templates={templates}
            />
          )}
          {activeSection === "audience" && <AudienceView />}
          {activeSection === "activity" && (
            <ActivityView
              canRecoverGmailSent={canRecover}
              failedQueue={queue.filter((item) => item.status === "failed")}
              onRecoverGmailSent={recover}
              recoveringGmailSent={recovering}
              sentMail={visibleSentMail}
            />
          )}
          {activeSection === "scraper" && <WebScraperContainer />}
          {activeSection === "tasks" && <TasksContainer />}
          {activeSection === "vault" && <VaultContainer />}
          {activeSection === "preferences" && <PreferencesContainer />}

          <footer className="fixed bottom-0 left-[220px] right-0 z-10 border-t border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-7">
            <div className="mx-auto flex min-h-8 max-w-[1500px] flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>Timeless · Your workspace, your pace</span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={13} /> {demoMode ? "No credentials stored · demo only" : "Credentials stored locally on this device"}
              </span>
            </div>
          </footer>
        </main>
      </div>

      <WorkspaceModals
        audience={audience}
        bccCount={copyRecipients.bccEmails.length}
        ccCount={copyRecipients.ccEmails.length}
        confirmOpen={confirmOpen}
        count={activeRecipients.length}
        currentSettings={smtpSettings}
        mailQuota={mailQuota}
        onClearSelection={clearSelection}
        onCloseConfirm={() => setConfirmOpen(false)}
        onClosePicker={closePicker}
        onCloseSettings={() => setSettingsOpen(false)}
        onConfirm={() => void beginSending()}
        onManageContacts={() => { closePicker(); setActiveSection("audience"); }}
        onToggleRecipient={toggleActiveRecipient}
        pickerOpen={pickerOpen}
        selectedIds={selectedIds}
        sending={sending}
        settingsOpen={settingsOpen}
      />
    </div>
  );
}

