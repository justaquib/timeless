import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { MailAttachment, MailTemplate, Note, Recipient, SentMailRecord } from "../domain/mailer";

interface MailerState {
  recipients: Recipient[];
  templates: MailTemplate[];
  notes: Note[];
  sentMail: SentMailRecord[];
  addRecipients: (recipients: Recipient[]) => number;
  removeRecipient: (id: string) => void;
  updateRecipient: (recipient: Recipient) => void;
  addSentMail: (record: SentMailRecord) => void;
  addTemplate: (
    template: Omit<MailTemplate, "id" | "updatedAt" | "attachments"> & {
      attachments?: MailAttachment[];
    },
  ) => string;
  updateTemplate: (template: MailTemplate) => void;
  removeTemplate: (id: string) => void;
  addNote: (note: Omit<Note, "id" | "updatedAt">) => string;
  updateNote: (note: Note) => void;
  removeNote: (id: string) => void;
  copyNote: (id: string) => string;
}

const MAX_STORED_SENT_MAIL = 5_000;
const PERSISTENCE_KEY = "timeless-mailer";
const LEGACY_PERSISTENCE_KEY = "postbird-mailer";
const storage = createJSONStorage(() => ({
  getItem: async (name: string) => {
    if (!isTauri()) {
      return localStorage.getItem(name)
        ?? (name === PERSISTENCE_KEY ? localStorage.getItem(LEGACY_PERSISTENCE_KEY) : null);
    }
    const legacy = localStorage.getItem(name)
      ?? (name === PERSISTENCE_KEY ? localStorage.getItem(LEGACY_PERSISTENCE_KEY) : null);
    const saved = await invoke<string | null>("load_workspace_state", { key: name, legacy });
    if (saved && legacy) {
      localStorage.removeItem(name);
      if (name === PERSISTENCE_KEY) localStorage.removeItem(LEGACY_PERSISTENCE_KEY);
    }
    return saved;
  },
  setItem: (name: string, value: string) => {
    if (isTauri()) {
      void invoke("save_workspace_state", { key: name, value }).catch((error: unknown) => {
        console.error(`Could not persist ${name} to the local database:`, error);
      });
      return;
    }
    localStorage.setItem(name, value);
  },
  removeItem: (name: string) => {
    if (isTauri()) return;
    localStorage.removeItem(name);
  },
}));

const initialTemplates: MailTemplate[] = [
  {
    id: "welcome-note",
    name: "A quick hello",
    subject: "A quick hello, {{name}}",
    body: "Hi {{name}},\n\nI wanted to reach out and introduce myself. Let me know if there's a good time to connect.\n\nBest,\nYour name",
    attachments: [],
    updatedAt: Date.now(),
  },
  {
    id: "product-update",
    name: "Product update",
    subject: "A few updates for you",
    body: "Hi {{name}},\n\nHere are a few things we've been working on that I thought you'd find useful.\n\nWould you like me to share more details?\n\nBest,\nYour name",
    attachments: [],
    updatedAt: Date.now(),
  },
];

export const useMailerStore = create<MailerState>()(
  persist(
    (set, get) => ({
      recipients: [],
      templates: initialTemplates,
      notes: [],
      sentMail: [],
      addRecipients: (incoming) => {
        const existing = get().recipients;
        const knownEmails = new Set(existing.map(({ email }) => email.toLowerCase()));
        const accepted: Recipient[] = [];

        for (const recipient of incoming) {
          const normalizedEmail = recipient.email.toLowerCase();
          if (knownEmails.has(normalizedEmail) || existing.length + accepted.length >= 100) {
            continue;
          }
          knownEmails.add(normalizedEmail);
          accepted.push(recipient);
        }

        set({ recipients: [...existing, ...accepted] });
        return accepted.length;
      },
      removeRecipient: (id) =>
        set((state) => ({
          recipients: state.recipients.filter((recipient) => recipient.id !== id),
        })),
      updateRecipient: (recipient) =>
        set((state) => ({
          recipients: state.recipients.map((current) =>
            current.id === recipient.id ? recipient : current,
          ),
        })),
      addSentMail: (record) =>
        set((state) => ({
          sentMail: [record, ...state.sentMail].slice(0, MAX_STORED_SENT_MAIL),
        })),
      addTemplate: (template) => {
        const id = crypto.randomUUID();
        set((state) => ({
          templates: [
            ...state.templates,
            { ...template, attachments: template.attachments ?? [], id, updatedAt: Date.now() },
          ],
        }));
        return id;
      },
      updateTemplate: (template) =>
        set((state) => ({
          templates: state.templates.map((current) =>
            current.id === template.id ? { ...template, updatedAt: Date.now() } : current,
          ),
        })),
      removeTemplate: (id) =>
        set((state) => ({
          templates: state.templates.filter((template) => template.id !== id),
        })),
      addNote: (note) => {
        const id = crypto.randomUUID();
        set((state) => ({
          notes: [
            ...state.notes,
            { ...note, id, updatedAt: Date.now() },
          ],
        }));
        return id;
      },
      updateNote: (note) =>
        set((state) => ({
          notes: state.notes.map((current) =>
            current.id === note.id ? { ...note, updatedAt: Date.now() } : current,
          ),
        })),
      removeNote: (id) =>
        set((state) => ({
          notes: state.notes.filter((note) => note.id !== id),
        })),
      copyNote: (id) => {
        const note = get().notes.find((note) => note.id === id);
        if (!note) return "";
        const newId = crypto.randomUUID();
        set((state) => ({
          notes: [
            ...state.notes,
            { ...note, id: newId, title: `${note.title} (copy)`, updatedAt: Date.now() },
          ],
        }));
        return newId;
      },
    }),
    {
      name: PERSISTENCE_KEY,
      storage,
      partialize: ({ recipients, templates, notes, sentMail }) => ({ recipients, templates, notes, sentMail }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<MailerState>;
        return {
          ...currentState,
          recipients: persisted.recipients ?? currentState.recipients,
          sentMail: persisted.sentMail ?? currentState.sentMail,
          templates: (persisted.templates ?? currentState.templates).map((template) => ({
            ...template,
            attachments: template.attachments ?? [],
          })),
        };
      },
    },
  ),
);
