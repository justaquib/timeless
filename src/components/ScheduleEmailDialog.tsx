import { useEffect, useState } from "react";
import { X } from "lucide-react";

interface ScheduleEmailDialogProps {
  open: boolean;
  error?: string | null;
  submitting?: boolean;
  onClose: () => void;
  onConfirm: (scheduledAtIso: string) => void;
}

function toDatetimeLocal(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ScheduleEmailDialog({
  open,
  error = null,
  submitting = false,
  onClose,
  onConfirm,
}: ScheduleEmailDialogProps) {
  const [value, setValue] = useState(() => {
    const date = new Date();
    date.setMinutes(date.getMinutes() + 1, 0, 0);
    return toDatetimeLocal(date);
  });

  useEffect(() => {
    if (!open) return;
    const date = new Date();
    date.setMinutes(date.getMinutes() + 1, 0, 0);
    setValue(toDatetimeLocal(date));
  }, [open]);

  if (!open) return null;

  const parsed = new Date(value);
  const invalid = !value || Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now();
  const min = toDatetimeLocal(new Date());

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Schedule send</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              This email will be sent from your connected account at the chosen time, even if
              Timeless is closed. Recipients and content are locked in now.
            </p>
          </div>
          <button
            aria-label="Close scheduling dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            disabled={submitting}
            onClick={onClose}
            type="button"
          >
            <X size={16} />
          </button>
        </div>

        <label className="mt-5 block text-xs font-semibold text-slate-600" htmlFor="schedule-at">
          Send at
          <input
            className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200 disabled:cursor-not-allowed disabled:bg-slate-50"
            disabled={submitting}
            onChange={(event) => setValue(event.target.value)}
            value={value}
            min={min}
            id="schedule-at"
            type="datetime-local"
          />
        </label>
        <p className="mt-2 text-[11px] leading-5 text-slate-400">
          Times use your device time zone. The absolute time is sent to the cloud service.
        </p>

        {invalid && (
          <p className="mt-3 text-xs font-medium text-rose-600" role="alert">
            Choose a time in the future.
          </p>
        )}
        {error && (
          <p className="mt-3 text-xs leading-5 text-rose-600" role="alert">
            {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button
            className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={submitting}
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-gray-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
            disabled={invalid || submitting}
            onClick={() => onConfirm(parsed.toISOString())}
            type="button"
          >
            {submitting ? "Scheduling..." : "Schedule send"}
          </button>
        </div>
      </div>
    </div>
  );
}