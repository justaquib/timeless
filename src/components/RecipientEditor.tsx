import { useState } from "react";
import type { FormEvent } from "react";
import { BadgeCheck, Pencil, Plus, Search, Trash2, Users, X } from "lucide-react";
import { toast } from "react-toastify";
import { z } from "zod";
import type { Recipient } from "../domain/mailer";
import type { SentBatch } from "../domain/sentBatches";
import { sortRecipients } from "../domain/mailer";

interface RecipientEditorProps {
  batch: SentBatch;
  audience: Recipient[];
  onAdd: (recipient: Recipient) => void;
  onUpdate: (recipient: Recipient) => void;
  onRemove: (id: string) => void;
}

const emailSchema = z.object({
  email: z.email("Enter a valid email address."),
});

export function RecipientEditor({
  batch,
  audience,
  onAdd,
  onUpdate,
  onRemove,
}: RecipientEditorProps) {
  const [search, setSearch] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [location, setLocation] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editOrganisation, setEditOrganisation] = useState("");
  const [editLocation, setEditLocation] = useState("");

  const originalEmails = new Set(
    batch.messages.map((message) => message.recipientEmail.toLowerCase()),
  );

  const filteredAudience = sortRecipients(
    audience.filter((recipient) =>
      `${recipient.name} ${recipient.email} ${recipient.phone ?? ""} ${recipient.organisation ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    ),
  );

  const resetForm = () => {
    setName("");
    setEmail("");
    setPhone("");
    setOrganisation("");
    setLocation("");
    setShowAddForm(false);
  };

  const handleAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = emailSchema.safeParse({ email: email.trim() });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    onAdd({
      id: crypto.randomUUID(),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      organisation: organisation.trim(),
      location: location.trim(),
    });
    toast.success("Contact added.");
    resetForm();
  };

  const startEdit = (recipient: Recipient) => {
    setEditingId(recipient.id);
    setEditName(recipient.name);
    setEditEmail(recipient.email);
    setEditPhone(recipient.phone ?? "");
    setEditOrganisation(recipient.organisation ?? "");
    setEditLocation(recipient.location ?? "");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName("");
    setEditEmail("");
    setEditPhone("");
    setEditOrganisation("");
    setEditLocation("");
  };

  const handleUpdate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingId) return;
    const parsed = emailSchema.safeParse({ email: editEmail.trim() });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    const original = audience.find((recipient) => recipient.id === editingId);
    if (!original) return;
    onUpdate({
      id: original.id,
      name: editName.trim(),
      email: editEmail.trim().toLowerCase(),
      phone: editPhone.trim(),
      organisation: editOrganisation.trim(),
      location: editLocation.trim(),
    });
    toast.success("Contact updated.");
    cancelEdit();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          Original batch recipients are marked. Edits apply to your saved contacts, not to the
          historical sent-email records.
        </p>
        <button
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          onClick={() => setShowAddForm((value) => !value)}
          type="button"
        >
          {showAddForm ? <X size={14} /> : <Plus size={14} />}
          {showAddForm ? "Cancel" : "Add contact"}
        </button>
      </div>

      {showAddForm && (
        <form className="grid gap-3 rounded-2xl bg-slate-50 p-4" onSubmit={handleAdd}>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setName(event.target.value)}
              placeholder="Contact name"
              value={name}
            />
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="email@example.com"
              type="email"
              value={email}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setPhone(event.target.value)}
              placeholder="Phone number"
              value={phone}
            />
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setOrganisation(event.target.value)}
              placeholder="Organisation"
              value={organisation}
            />
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Location"
              value={location}
            />
          </div>
          <div className="flex justify-end">
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-900"
              type="submit"
            >
              <Plus size={15} /> Add
            </button>
          </div>
        </form>
      )}

      {editingId && (
        <form
          className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"
          onSubmit={handleUpdate}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setEditName(event.target.value)}
              placeholder="Contact name"
              value={editName}
            />
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setEditEmail(event.target.value)}
              placeholder="email@example.com"
              type="email"
              value={editEmail}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setEditPhone(event.target.value)}
              placeholder="Phone number"
              value={editPhone}
            />
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setEditOrganisation(event.target.value)}
              placeholder="Organisation"
              value={editOrganisation}
            />
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setEditLocation(event.target.value)}
              placeholder="Location"
              value={editLocation}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              onClick={cancelEdit}
              type="button"
            >
              Cancel
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-900"
              type="submit"
            >
              Save
            </button>
          </div>
        </form>
      )}

      <label className="relative block">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
        <input
          aria-label="Search contacts"
          className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search contacts"
          type="search"
          value={search}
        />
      </label>

      {filteredAudience.length ? (
        <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-100">
          {filteredAudience.map((recipient) => {
            const isOriginal = originalEmails.has(recipient.email.toLowerCase());
            return (
              <div className="flex items-center gap-3 px-4 py-3" key={recipient.id}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-800">
                    {recipient.name || recipient.email}
                  </p>
                  <p className="truncate text-xs text-slate-500">{recipient.email}</p>
                </div>
                {isOriginal && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                    <BadgeCheck size={11} /> Original
                  </span>
                )}
                <button
                  aria-label={`Edit ${recipient.email}`}
                  className="rounded-lg p-2 text-slate-300 hover:bg-gray-100 hover:text-gray-900"
                  onClick={() => startEdit(recipient)}
                  type="button"
                >
                  <Pencil size={14} />
                </button>
                <button
                  aria-label={`Remove ${recipient.email}`}
                  className="rounded-lg p-2 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                  onClick={() => onRemove(recipient.id)}
                  type="button"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center px-6 py-10 text-center">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-slate-50 text-slate-400">
            <Users size={18} />
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-800">
            {audience.length ? "No matching contacts" : "Your contact list is empty"}
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Add a contact to include them in future follow-up emails.
          </p>
        </div>
      )}
    </div>
  );
}
