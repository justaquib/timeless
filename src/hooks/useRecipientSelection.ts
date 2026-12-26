import { useCallback, useEffect, useMemo, useState } from "react";
import { sortRecipients } from "../domain/mailer";
import { useMailerStore } from "../store/mailerStore";

export function useRecipientSelection() {
  const audience = useMailerStore((state) => state.recipients);
  const sortedAudience = useMemo(() => sortRecipients(audience), [audience]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const recipients = useMemo(
    () => sortedAudience.filter((recipient) => selectedIds.includes(recipient.id)),
    [sortedAudience, selectedIds],
  );

  useEffect(() => {
    const audienceIds = new Set(sortedAudience.map((recipient) => recipient.id));
    setSelectedIds((current) => current.filter((id) => audienceIds.has(id)));
  }, [sortedAudience]);

  const toggleRecipient = useCallback((id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((selectedId) => selectedId !== id) : [...current, id],
    );
  }, []);

  const removeRecipient = useCallback((id: string) => {
    setSelectedIds((current) => current.filter((selectedId) => selectedId !== id));
  }, []);

  const openPicker = useCallback(() => setPickerOpen(true), []);
  const closePicker = useCallback(() => setPickerOpen(false), []);
  const clearSelection = useCallback(() => setSelectedIds([]), []);

  return {
    audience: sortedAudience,
    recipients,
    selectedIds,
    pickerOpen,
    openPicker,
    closePicker,
    toggleRecipient,
    removeRecipient,
    clearSelection,
  };
}
