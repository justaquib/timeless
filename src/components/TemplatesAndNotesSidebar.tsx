import { useState } from "react";
import {
  Copy,
  Delete,
  Edit2,
  FileText,
  Mail,
  Plus,
  X,
} from "lucide-react";
import type { MailTemplate, Note } from "../domain/mailer";
import { useMailerStore } from "../store/mailerStore";

interface TemplatesAndNotesSidebarProps {
  open: boolean;
  onClose: () => void;
  onInsertTemplate: (template: MailTemplate) => void;
}

export function TemplatesAndNotesSidebar({
  open,
  onClose,
  onInsertTemplate,
}: TemplatesAndNotesSidebarProps) {
  const templates = useMailerStore((state) => state.templates);
  const notes = useMailerStore((state) => state.notes);
  const addNote = useMailerStore((state) => state.addNote);
  const updateNote = useMailerStore((state) => state.updateNote);
  const removeNote = useMailerStore((state) => state.removeNote);
  const copyNote = useMailerStore((state) => state.copyNote);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");

  const startEdit = (note: Note) => {
    setEditingNoteId(note.id);
    setDraftTitle(note.title);
    setDraftContent(note.content);
  };

  const saveEdit = () => {
    if (editingNoteId === null) {
      addNote({ title: draftTitle.trim(), content: draftContent.trim() });
    } else {
      updateNote({
        id: editingNoteId,
        title: draftTitle.trim(),
        content: draftContent.trim(),
        updatedAt: Date.now(),
      });
    }
    setEditingNoteId(null);
    setDraftTitle("");
    setDraftContent("");
  };

  const cancelEdit = () => {
    setEditingNoteId(null);
    setDraftTitle("");
    setDraftContent("");
  };

  const handleRemoveNote = (id: string) => {
    removeNote(id);
    if (editingNoteId === id) cancelEdit();
  };

  const handleCopyNote = (id: string) => {
    copyNote(id);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Templates and notes"
    >
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />
      <aside className="relative w-full max-w-md flex-1 flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Mail className="text-slate-500" size={16} />
            <h3 className="text-sm font-semibold text-slate-900">Templates & notes</h3>
          </div>
          <button
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
            onClick={onClose}
            type="button"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <section>
            <div className="flex items-center justify-between mb-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Templates
              </p>
            </div>
            <div className="space-y-1.5">
              {templates.length === 0 ? (
                <p className="text-xs text-slate-400">No templates yet.</p>
              ) : (
                templates.map((template) => (
                  <button
                    key={template.id}
                    className="w-full flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                    onClick={() => {
                      onInsertTemplate(template);
                      onClose();
                    }}
                    type="button"
                  >
                    <FileText size={14} className="shrink-0 text-slate-400" />
                    <span className="truncate font-medium">{template.name}</span>
                    <p className="ml-auto min-w-0 flex-1 truncate text-[10px] text-slate-400">
                      {template.subject}
                    </p>
                  </button>
                ))
              )}
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between mb-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Notes
              </p>
              <button
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                onClick={() => {
                  setEditingNoteId(null);
                  setDraftTitle("");
                  setDraftContent("");
                }}
                type="button"
              >
                <Plus size={13} /> New note
              </button>
            </div>
            <div className="space-y-1.5">
              {notes.length === 0 ? (
                <p className="text-xs text-slate-400">No notes yet.</p>
              ) : (
                notes.map((note) => {
                  const editing = editingNoteId === note.id;
                  if (editing) {
                    return (
                      <div
                        key={note.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3 shadow-sm"
                      >
                        <input
                          className="mb-2 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
                          defaultValue={note.title}
                          onChange={(event) => setDraftTitle(event.target.value)}
                          autoFocus
                        />
                        <textarea
                          className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-gray-500 focus:ring-1 focus:ring-gray-500"
                          defaultValue={note.content}
                          onChange={(event) => setDraftContent(event.target.value)}
                          rows={3}
                        />
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            className="rounded-lg border border-transparent bg-green-100 px-2.5 py-1.5 text-xs font-medium text-green-800 hover:bg-green-200"
                            onClick={saveEdit}
                            type="button"
                          >
                            Save
                          </button>
                          <button
                            className="rounded-lg border border-transparent bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200"
                            onClick={cancelEdit}
                            type="button"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={note.id}
                      className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:border-gray-300"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {note.title}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                            {note.content}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            aria-label={`Copy ${note.title}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                            onClick={() => handleCopyNote(note.id)}
                            type="button"
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            aria-label={`Edit ${note.title}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                            onClick={() => startEdit(note)}
                            type="button"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            aria-label={`Delete ${note.title}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            onClick={() => handleRemoveNote(note.id)}
                            type="button"
                          >
                            <Delete size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
