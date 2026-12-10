import { Activity, ChevronDown, FileText, Gauge, Inbox, KeyRound, ListTodo, MessageSquareReply, MoreHorizontal, Search, Send, Settings, SlidersHorizontal, Sparkles, Users } from "lucide-react";
import type { Section } from "../domain/workspace";
import { useMailerStore } from "../store/mailerStore";
import appIcon from "../assets/timeless-logo.png";

const navItems: { id: Section; label: string; icon: typeof Send }[] = [
  { id: "dashboard", label: "Dashboard", icon: Gauge },
  { id: "follow-up", label: "Follow up", icon: MessageSquareReply },
  { id: "compose", label: "Compose", icon: Send },
  { id: "templates", label: "Templates", icon: FileText },
  { id: "audience", label: "Audience", icon: Users },
  { id: "activity", label: "Sent", icon: Activity },
  { id: "tasks", label: "Tasks", icon: ListTodo },
  { id: "vault", label: "Vault", icon: KeyRound },
  { id: "scraper", label: "Web scraper", icon: Search },
  { id: "preferences", label: "Preferences", icon: SlidersHorizontal },
];

export function Sidebar({
  activeSection,
  onNavigate,
  onOpenSettings,
  connected,
  demoMode,
  demoSentCount,
  gmailAccount,
  gmailName,
  gmailPicture,
}: {
  activeSection: Section;
  onNavigate: (section: Section) => void;
  onOpenSettings: () => void;
  connected: boolean;
  demoMode: boolean;
  demoSentCount?: number;
  gmailAccount?: string;
  gmailName?: string | null;
  gmailPicture?: string | null;
}) {
  const recipients = useMailerStore((state) => state.recipients);
  const templates = useMailerStore((state) => state.templates);
  const sentMail = useMailerStore((state) => state.sentMail);
  const accountName = demoMode ? "Timeless Demo" : gmailName?.trim() || gmailAccount || "Gmail not connected";
  const accountInitials = accountName
    .split("@", 1)[0]
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const accountDescription = demoMode
    ? "Sample workspace · no live services"
    : gmailAccount
      ? gmailName
        ? gmailAccount
        : "Reconnect Gmail to load your profile"
      : gmailName
        ? "Google account"
        : "Connect Gmail to see your profile";
  return (
    <aside className="fixed inset-y-0 left-0 z-20 flex w-[220px] flex-col overflow-y-auto border-r border-t border-slate-200 bg-white px-3.5 py-4">
      <div className="flex items-center gap-3 px-2">
        <img alt="" className="size-9 object-contain border! border-slate-200! rounded-xl" src={appIcon} />
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-tight text-slate-900">Timeless</p>
          <p className="whitespace-nowrap text-[9px] font-medium tracking-wide text-slate-400">PERSONAL WORKSPACE</p>
        </div>
        <button aria-label="More options" className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
          <MoreHorizontal size={18} />
        </button>
      </div>

      <div className="mt-6 rounded-xl bg-slate-50 p-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-white text-black shadow-sm">
            <Inbox size={17} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-800">Personal workspace</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Your personal space</p>
          </div>
          <ChevronDown size={15} className="text-slate-400" />
        </div>
      </div>

      <p className="mb-2 mt-6 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Workspace</p>
      <nav className="space-y-1">
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = activeSection === id;
          const count =
            id === "audience"
              ? recipients.length
              : id === "templates"
                ? templates.length
                : id === "activity"
                  ? demoSentCount ?? sentMail.length
                  : undefined;
          return (
            <button
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                active ? "bg-gray-100 text-gray-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
              key={id}
              onClick={() => onNavigate(id)}
              type="button"
            >
              <Icon size={17} strokeWidth={active ? 2.2 : 1.8} />
              <span className="flex-1">{label}</span>
              {count !== undefined && <span className={`text-xs ${active ? "text-gray-1000" : "text-slate-400"}`}>{count}</span>}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto">
        <div className="mb-3 rounded-xl border border-slate-200 bg-linear-to-br from-violet-50/80 to-white p-3 shadow-sm">
          <div className="mb-2 flex size-7 items-center justify-center rounded-lg bg-white text-indigo-600 shadow-sm">
            <Sparkles size={14} />
          </div>
          <p className="text-xs font-semibold text-slate-900">Keep conversations moving</p>
          <p className="mt-1 text-[11px] leading-4 text-slate-500">
            Compose, follow up, and manage your audience in one calm place.
          </p>
        </div>
        <div className="mt-6 border-t border-slate-100 pt-4">
          <div className="mb-3 flex items-center justify-between px-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Mail account</p>
            <span className={`size-2 rounded-full ${demoMode ? "bg-amber-500" : connected ? "bg-emerald-500" : "bg-slate-300"}`} />
          </div>
          {demoMode ? (
            <div className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-slate-600">
              <Settings size={17} />
              <span className="flex-1">Demo account</span>
              <span className="text-[10px] text-amber-700">Simulated</span>
            </div>
          ) : (
            <button
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-600 hover:bg-slate-50"
              onClick={onOpenSettings}
              type="button"
            >
              <Settings size={17} />
              <span className="flex-1">Mail settings</span>
              <span className="text-[10px] text-slate-400">{connected ? "Ready" : "Setup"}</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-3 border-t border-slate-100 px-2 pt-3">
          <div className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-violet-100 text-xs font-bold text-violet-700">
            <span>{accountInitials || "G"}</span>
            {gmailPicture && (
              <img
                alt=""
                className="absolute inset-0 size-full object-cover"
                onError={(event) => {
                  event.currentTarget.style.visibility = "hidden";
                }}
                referrerPolicy="no-referrer"
                src={gmailPicture}
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-800">{accountName}</p>
            <p className="truncate text-[11px] text-slate-400">{accountDescription}</p>
          </div>
          <MoreHorizontal size={17} className="text-slate-400" />
        </div>
      </div>
    </aside>
  );
}

