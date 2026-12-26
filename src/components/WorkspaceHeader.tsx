import { LogOut } from "lucide-react";
import type { PublicSmtpSettings } from "../domain/mailer";

export function WorkspaceHeader({
  gmailAccount,
  smtpSettings,
  canConnectGmail,
  demoMode,
  onSignOut,
  onConnectGmail,
  title,
  description,
  actions,
}: {
  gmailAccount?: string;
  smtpSettings?: PublicSmtpSettings | null;
  canConnectGmail: boolean;
  demoMode: boolean;
  onSignOut: () => void;
  onConnectGmail: () => void;
  title?: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  const showGmailAccount = Boolean(
    gmailAccount &&
      (!smtpSettings ||
        smtpSettings.fromEmail.trim().toLowerCase() !== gmailAccount.trim().toLowerCase()),
  );

  return (
    <header className="workspace-header sticky top-0 z-10 flex min-h-[64px] items-center justify-between border-b border-t border-slate-200/80 bg-white/90 px-5 backdrop-blur-xl sm:px-6">
      <div className="flex-1 min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
          {title ?? "Follow Up"}
        </p>
        {description && (
          <p className="mt-0.5 text-[10px] leading-4 text-slate-500">{description}</p>
        )}
      </div>
      <div className="flex items-center gap-2.5">
        <div className={`hidden items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-medium sm:flex ${demoMode ? "bg-amber-50 text-amber-800" : smtpSettings ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
          <span className={`size-1.5 rounded-full ${demoMode ? "bg-amber-500" : smtpSettings ? "bg-emerald-500" : "bg-slate-400"}`} />
          {demoMode ? (
            <>
              <span>Demo connection · simulated</span>
              <span>{smtpSettings?.fromEmail}</span>
            </>
          ) : smtpSettings ? (
            <>
              <span>Sending as</span>
              <span>{smtpSettings.fromEmail}</span>
            </>
          ) : (
            "Mail not connected"
          )}
        </div>
        {gmailAccount ? (
          <>
            {showGmailAccount && (
              <span className="hidden max-w-48 truncate text-xs text-slate-500 xl:block">
                Gmail · {gmailAccount}
              </span>
            )}
            <button
              aria-label="Sign out of Gmail"
              className="flex size-9 items-center justify-center rounded-full bg-violet-100 text-violet-700 hover:bg-violet-200"
              onClick={onSignOut}
              title="Sign out of Gmail"
              type="button"
            >
              <LogOut size={15} />
            </button>
          </>
        ) : canConnectGmail ? (
          <button
            className="rounded-full bg-violet-100 px-3 py-2 text-[11px] font-semibold text-violet-700 hover:bg-violet-200"
            onClick={onConnectGmail}
            type="button"
          >
            Connect Gmail
          </button>
        ) : null}
        {actions}
      </div>
    </header>
  );
}
