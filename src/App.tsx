import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import { Settings, ShieldCheck } from "lucide-react";
import { toast } from "react-toastify";
import { useMailerStore } from "./store/mailerStore";
import { usePreferencesStore } from "./store/preferencesStore";
import { countSuccessfulSends, parseEmailAddressList } from "./domain/mailer";
import { mailQuotaBlockReason } from "./domain/mailLimits";
import type { EmailCopyRecipients, SentPeriod } from "./domain/mailer";
import { sectionDetails } from "./domain/workspace";
import type { Section } from "./domain/workspace";
import { ActivityView } from "./components/ActivityView";
import { AudienceView } from "./components/AudienceView";
import { ComposeView } from "./components/ComposeView";
import { DashboardContainer } from "./components/DashboardContainer";
import { GmailLoginScreen } from "./components/GmailLoginScreen";
import { Sidebar } from "./components/Sidebar";
import { SplashScreen } from "./components/SplashScreen";
import { TemplatesView } from "./components/TemplatesView";
import { RepliesContainer } from "./components/RepliesContainer";
import { WorkspaceModals } from "./components/WorkspaceModals";
import { WorkspaceHeader } from "./components/WorkspaceHeader";
import { PreferencesContainer } from "./components/PreferencesContainer";
import { WebScraperContainer } from "./components/WebScraperContainer";
import { TasksContainer } from "./components/TasksContainer";
import { VaultContainer } from "./components/VaultContainer";
import { useGmailAuth } from "./hooks/useGmailAuth";
import { useReplyFollowUp } from "./hooks/useReplyFollowUp";
import { sentMailHistoryQueryKey, useSentMailHistory } from "./hooks/useSentMailHistory";
import { useSendQueue } from "./hooks/useSendQueue";
import { useMailSendQuota, useSmtpSettings } from "./hooks/useSmtpSettings";
import { useRecipientSelection } from "./hooks/useRecipientSelection";
import { useWindowAppearance } from "./hooks/useWindowAppearance";

function WorkspaceApp({
  gmailAccount,
  gmailName,
  gmailPicture,
  onSignOut,
  onConnectGmail,
}: {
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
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
  const { data: smtpSettings } = useSmtpSettings();
  const { sentMail, canRecover, recovering, recover } = useSentMailHistory(gmailAccount, smtpSettings);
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
  const followUp = useReplyFollowUp({
    clearSelection,
    setDraftSubject,
    setDraftBody,
    setDraftCc,
    setDraftBcc,
    setSelectedTemplateId,
    setActiveSection,
  });
  const activeRecipients = followUp.recipient ? [followUp.recipient] : recipients;
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId);
  const deliveryRecipientCount = (copies: EmailCopyRecipients) =>
    activeRecipients.length * (1 + copies.ccEmails.length + copies.bccEmails.length);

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
    setSelectedTemplateId(id);
    const template = templates.find((item) => item.id === id);
    setDraftSubject(template?.subject ?? "");
    setDraftBody(template?.body ?? "");
  };

  const beginSending = async () => {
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

  const sentCount = countSuccessfulSends(sentMail, sentPeriod);
  const appearance = usePreferencesStore((state) => state.appearance);

  return (
    <div className={`workspace-theme ${appearance}-theme min-h-screen bg-[#0a0a0a] text-slate-800`}>
      <Sidebar
        activeSection={activeSection}
        connected={Boolean(smtpSettings)}
        gmailAccount={gmailAccount}
        gmailName={gmailName}
        gmailPicture={gmailPicture}
        onNavigate={setActiveSection}
        onOpenSettings={() => {
          if (!sending) setSettingsOpen(true);
        }}
      />
      <div className="ml-[220px] min-h-screen min-w-0">
        <WorkspaceHeader
          canConnectGmail={isTauri()}
          gmailAccount={gmailAccount}
          onConnectGmail={onConnectGmail}
          onSignOut={onSignOut}
          smtpSettings={smtpSettings}
        />

        <main className="mx-auto max-w-[1500px] px-4 py-5 pb-24 sm:px-6 lg:px-7">
          {activeSection !== "tasks" && activeSection !== "vault" && (
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">{sectionDetails[activeSection].title}</h1>
                <p className="mt-1 text-xs text-slate-500">{sectionDetails[activeSection].description}</p>
              </div>
              {activeSection === "compose" && (
                <button
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-600 shadow-sm hover:border-gray-300 hover:text-gray-900"
                  disabled={sending}
                  onClick={() => setSettingsOpen(true)}
                  type="button"
                >
                  <Settings size={15} /> {smtpSettings ? "Mail settings" : "Connect mail"}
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
              recentSent={sentMail}
              sentCount={sentCount}
              sentPeriod={sentPeriod}
            />
          )}
          {activeSection === "follow-up" && (
            <RepliesContainer
              gmailAccount={gmailAccount}
              onConnect={onConnectGmail}
              onFollowUp={followUp.begin}
              onReconnect={onSignOut}
              sentMail={sentMail}
            />
          )}
          {activeSection === "compose" && (
            <ComposeView
              audienceCount={audience.length}
              bcc={draftBcc}
              body={draftBody}
              cc={draftCc}
              onOpenRecipientPicker={() => { followUp.clear(); openPicker(); }}
              onRemoveRecipient={(id) => followUp.recipient ? followUp.clear() : removeRecipient(id)}
              onGoToAudience={() => { followUp.clear(); setActiveSection("audience"); }}
              onGoToTemplates={() => setActiveSection("templates")}
              onRequestSend={requestSend}
              onSaveDraft={saveFromCompose}
              onStop={stopSending}
              queue={queue} signature={signature}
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
              sentMail={sentMail}
            />
          )}
          {activeSection === "scraper" && <WebScraperContainer />}
          {activeSection === "tasks" && <TasksContainer />}
          {activeSection === "vault" && <VaultContainer />}
          {activeSection === "preferences" && <PreferencesContainer />}

          <footer className="fixed bottom-0 left-[220px] right-0 z-10 border-t border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-7">
            <div className="mx-auto flex min-h-8 max-w-[1500px] flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>Timeless · Your workspace, your pace</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} /> Credentials stored locally on this device</span>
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
        onToggleRecipient={toggleRecipient}
        pickerOpen={pickerOpen}
        selectedIds={selectedIds}
        sending={sending}
        settingsOpen={settingsOpen}
      />
    </div>
  );
}

export function App() {
  const [splashComplete, setSplashComplete] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const musicEnabled = usePreferencesStore((state) => state.splashMusicEnabled);
  useWindowAppearance();
  const gmailAuth = useGmailAuth();

  if (!splashComplete) {
    return <SplashScreen musicEnabled={musicEnabled} onComplete={() => setSplashComplete(true)} />;
  }

  if (isTauri() && !gmailAuth.account && !offlineMode) {
    return (
      <GmailLoginScreen
        error={gmailAuth.signInError}
        loading={gmailAuth.isLoading}
        loadError={gmailAuth.loadError}
        onContinueWithoutGmail={() => setOfflineMode(true)}
        onSignIn={() => void gmailAuth.signIn()}
        signingIn={gmailAuth.signingIn}
      />
    );
  }

  return (
    <WorkspaceApp
      gmailAccount={gmailAuth.account?.email}
      gmailName={gmailAuth.account?.name}
      gmailPicture={gmailAuth.account?.picture}
      onConnectGmail={() => setOfflineMode(false)}
      onSignOut={() => {
        void gmailAuth.signOut().catch((error: unknown) => toast.error(String(error)));
      }}
    />
  );
}

export default App;
