import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { CloudOff, LoaderCircle, ShieldCheck } from "lucide-react";
import { toast } from "react-toastify";
import { getSchedulerConfig } from "../services/schedulerApi";

export function SchedulerSettings({
  onConfigure,
}: {
  onConfigure: (url: string, apiKey: string) => Promise<void>;
}) {
  const [url, setUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [configured, setConfigured] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getSchedulerConfig()
      .then((config) => {
        if (!active) return;
        setUrl(config.url);
        setConfigured(config.configured);
        setLoaded(true);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      active = false;
    };
  }, []);

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onConfigure(url.trim(), apiKey.trim());
      setConfigured(true);
      setApiKey("");
      toast.success("Scheduled sending configured.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-black">
          <CloudOff size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-slate-900">Scheduled sending</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Send compose batches at a chosen time from an always-on cloud service, even when
            this app or your computer is off.
          </p>
        </div>
      </div>

      {!isTauri() ? (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
          Scheduled sending is available in the desktop app.
        </p>
      ) : (
        <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
          <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">
            Scheduler URL
            <input
              autoComplete="off"
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200 disabled:cursor-not-allowed disabled:bg-slate-50"
              disabled={saving || !loaded}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://your-scheduler.example.com"
              required
              type="url"
              value={url}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">
            API key
            <input
              autoComplete="off"
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200 disabled:cursor-not-allowed disabled:bg-slate-50"
              disabled={saving || !loaded}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={
                configured
                  ? "Enter the current key to update or rotate it"
                  : "Paste the scheduler API key"
              }
              required
              type="password"
              value={apiKey}
            />
          </label>
          {error && (
            <p className="text-xs leading-5 text-rose-600 sm:col-span-2" role="alert">
              {error}
            </p>
          )}
          {configured && (
            <p className="flex items-start gap-2 text-xs leading-5 text-emerald-700 sm:col-span-2">
              <ShieldCheck className="mt-0.5 shrink-0" size={14} />
              Connected to {url || "the scheduler service"}. The API key is stored in this
              app&apos;s secure storage and is not displayed.
            </p>
          )}
          <div className="flex items-center justify-end gap-2 sm:col-span-2">
            <button
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-gray-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
              disabled={!loaded || saving || apiKey.trim().length < 16}
              type="submit"
            >
              {saving && <LoaderCircle className="animate-spin" size={16} />}
              {configured ? "Update & test" : "Save & test"}
            </button>
          </div>
        </form>
      )}
      <p className="mt-3 text-[11px] leading-5 text-slate-400">
        Use HTTPS. Scheduled messages are encrypted with your SMTP credentials in transit and
        at rest, and the credentials are discarded after delivery. Rotating the key requires
        updating the service and re-entering it here.
      </p>
    </section>
  );
}