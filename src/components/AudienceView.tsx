import { useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { ArrowDownToLine, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { toast } from "react-toastify";
import { z } from "zod";
import { parseRecipientFile, sortRecipients } from "../domain/mailer";
import { useMailerStore } from "../store/mailerStore";

export function AudienceView() {
  const recipients = useMailerStore((state) => state.recipients);
  const addRecipients = useMailerStore((state) => state.addRecipients);
  const removeRecipient = useMailerStore((state) => state.removeRecipient);
  const updateRecipient = useMailerStore((state) => state.updateRecipient);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [location, setLocation] = useState("");
  const [search, setSearch] = useState("");
  const [editingRecipient, setEditingRecipient] = useState<(typeof recipients)[number] | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editOrganisation, setEditOrganisation] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const visibleRecipients = sortRecipients(
    recipients.filter((recipient) =>
      `${recipient.name} ${recipient.email} ${recipient.phone ?? ""} ${recipient.organisation ?? ""} ${recipient.location ?? ""}`.toLowerCase().includes(search.toLowerCase()),
    ),
  );

  const handleAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!z.email().safeParse(normalizedEmail).success) {
      toast.error("Enter a valid email address.");
      return;
    }
    const added = addRecipients([{ id: crypto.randomUUID(), name: name.trim(), email: normalizedEmail, phone: phone.trim(), organisation: organisation.trim(), location: location.trim() }]);
    if (added) {
      toast.success("Contact added.");
      setName("");
      setEmail("");
      setPhone("");
      setOrganisation("");
      setLocation("");
    } else {
      toast.info(recipients.length >= 100 ? "Your list is limited to 100 contacts." : "That email is already on your list.");
    }
  };

  const startEdit = (recipient: (typeof recipients)[number]) => {
    setEditingRecipient(recipient);
    setEditName(recipient.name);
    setEditEmail(recipient.email);
    setEditPhone(recipient.phone ?? "");
    setEditOrganisation(recipient.organisation ?? "");
    setEditLocation(recipient.location ?? "");
  };
    const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = parseRecipientFile(await file.text());
      const added = addRecipients(parsed);
      if (added === 0) {
        toast.info(parsed.length ? "No new contacts added. They may already be on your list or the 100-contact limit is full." : "No email addresses found in that file.");
      } else {
        const skipped = parsed.length - added;
        toast.success(`Added ${added} contact${added === 1 ? "" : "s"}${skipped ? `; skipped ${skipped} duplicate or over-limit entries` : ""}.`);
      }
    } catch (error) {
      toast.error(`Could not read the contact file: ${String(error)}`);
    } finally {
      event.target.value = "";
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Client list</p>
            <p className="mt-1 text-xs text-slate-500">Add contacts individually or import a CSV / text file.</p>
          </div>
          <div className="rounded-xl bg-gray-100 px-3 py-2 text-xs font-semibold text-gray-900">{recipients.length} / 100 contacts</div>
        </div>
        <div className="mt-5 grid gap-3 rounded-2xl bg-slate-50 p-4 lg:grid-cols-[1fr_1.2fr_1fr_1fr_1fr_auto]">
          <form className="contents" onSubmit={handleAdd}>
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
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setPhone(event.target.value)}
              placeholder="Phone number"
              value={phone}
            />
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setOrganisation(event.target.value)}
              placeholder="Organisation name"
              value={organisation}
            />
            <input
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Location"
              value={location}
            />
            <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-900" type="submit"><Plus size={16} /> Add</button>
          </form>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-400">CSV columns can be name and email. Maximum 100 unique addresses.</p>
          <input accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={handleFile} ref={fileInput} type="file" />
          <button
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-600 hover:border-gray-300 hover:bg-gray-100 hover:text-gray-900"
            onClick={() => fileInput.current?.click()}
            type="button"
          >
            <ArrowDownToLine size={15} /> Import contacts
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Contacts</p>
            <p className="mt-1 text-xs text-slate-500">These addresses are never exposed to other recipients.</p>
          </div>
          <label className="relative block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input className="w-52 rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-gray-500" onChange={(event) => setSearch(event.target.value)} placeholder="Search contacts" value={search} />
          </label>
        </div>
        {visibleRecipients.length ? (
          <div className="divide-y divide-slate-100">
            {visibleRecipients.map((recipient, index) => (
              <div className="flex items-center gap-3 px-5 py-3" key={recipient.id}>
                <div className={`flex size-9 items-center justify-center rounded-full text-xs font-bold ${index % 2 ? "bg-rose-100 text-rose-700" : "bg-sky-100 text-sky-700"}`}>{(recipient.name || recipient.email).slice(0, 1).toUpperCase()}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-800">{recipient.name || "—"}</p>
                  <p className="truncate text-xs text-slate-500">{recipient.email}</p>
                  {(recipient.phone || recipient.organisation || recipient.location) ? (
                    <p className="truncate text-[11px] text-slate-400">{[recipient.phone, recipient.organisation, recipient.location].filter(Boolean).join(" · ")}</p>
                  ) : null}
                </div>
                <span className="hidden rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-600 sm:inline">Ready</span>
                <button aria-label={`Edit ${recipient.email}`} className="rounded-lg p-2 text-slate-300 hover:bg-gray-100 hover:text-gray-1000" onClick={() => startEdit(recipient)} type="button"><Pencil size={15} /></button>
                <button aria-label={`Remove ${recipient.email}`} className="rounded-lg p-2 text-slate-300 hover:bg-rose-50 hover:text-rose-500" onClick={() => removeRecipient(recipient.id)} type="button"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-slate-50 text-slate-400"><Users size={21} /></div>
            <p className="mt-3 text-sm font-semibold text-slate-800">{recipients.length ? "No matching contacts" : "Your contact list is empty"}</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">Add a contact above or import a CSV file. You can send to up to 100 clients in one sequence.</p>
          </div>
        )}
      </section>
      {editingRecipient && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
          <section aria-modal="true" className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl" role="dialog">
            <h2 className="text-lg font-semibold text-slate-900">Edit contact</h2>
            <form
              className="mt-4 grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                const normalizedEmail = editEmail.trim().toLowerCase();
                if (!z.email().safeParse(normalizedEmail).success) {
                  toast.error("Enter a valid email address.");
                  return;
                }
                updateRecipient({
                  id: editingRecipient.id,
                  name: editName.trim(),
                  email: normalizedEmail,
                  phone: editPhone.trim(),
                  organisation: editOrganisation.trim(),
                  location: editLocation.trim(),
                });
                toast.success("Contact updated.");
                setEditingRecipient(null);
              }}
            >
              <input className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200" onChange={(e) => setEditName(e.target.value)} placeholder="Contact name" value={editName} />
              <input className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200" onChange={(e) => setEditEmail(e.target.value)} placeholder="email@example.com" type="email" value={editEmail} />
              <input className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200" onChange={(e) => setEditPhone(e.target.value)} placeholder="Phone number" value={editPhone} />
              <input className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200" onChange={(e) => setEditOrganisation(e.target.value)} placeholder="Organisation name" value={editOrganisation} />
              <input className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200" onChange={(e) => setEditLocation(e.target.value)} placeholder="Location" value={editLocation} />
              <div className="mt-2 flex justify-end gap-2">
                <button className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100" onClick={() => setEditingRecipient(null)} type="button">Cancel</button>
                <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-900" type="submit">Save</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

