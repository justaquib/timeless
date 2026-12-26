import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: React.ReactNode;
}

export function Modal({ open, onClose, title, children, footer }: ModalProps) {
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (!open) setFullscreen(false);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className={`relative flex flex-col bg-white shadow-2xl rounded-xl border border-slate-200 ${
          fullscreen ? "w-full h-full" : "w-[75vw] h-[75vh] max-w-[75vw] max-h-[75vh]"
        }`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <div className="flex items-center gap-1">
            <button
              aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
              onClick={() => setFullscreen((value) => !value)}
              type="button"
            >
              {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button
              aria-label="Close"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
              onClick={onClose}
              type="button"
            >
              <X size={15} />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="shrink-0 border-t border-slate-100 px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}
