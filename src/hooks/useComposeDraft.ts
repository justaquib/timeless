import { useCallback, useEffect, useState } from "react";
import { useMailerStore } from "../store/mailerStore";

interface UseComposeDraftOptions {
  onSelectTemplate?: (id: string) => void;
}

export function useComposeDraft({ onSelectTemplate }: UseComposeDraftOptions = {}) {
  const templates = useMailerStore((state) => state.templates);
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    () => useMailerStore.getState().templates[0]?.id ?? "",
  );
  const [draftSubject, setDraftSubject] = useState(
    () => useMailerStore.getState().templates[0]?.subject ?? "",
  );
  const [draftBody, setDraftBody] = useState(
    () => useMailerStore.getState().templates[0]?.body ?? "",
  );
  const [draftCc, setDraftCc] = useState("");
  const [draftBcc, setDraftBcc] = useState("");

  useEffect(() => {
    if (!templates.length) {
      setSelectedTemplateId("");
      setDraftSubject("");
      setDraftBody("");
      return;
    }
    if (selectedTemplateId && !templates.some((template) => template.id === selectedTemplateId)) {
      const firstTemplate = templates[0];
      setSelectedTemplateId(firstTemplate.id);
      setDraftSubject(firstTemplate.subject);
      setDraftBody(firstTemplate.body);
    }
  }, [templates, selectedTemplateId]);

  const selectTemplate = useCallback(
    (id: string) => {
      setSelectedTemplateId(id);
      const template = templates.find((item) => item.id === id);
      setDraftSubject(template?.subject ?? "");
      setDraftBody(template?.body ?? "");
      onSelectTemplate?.(id);
    },
    [templates, onSelectTemplate],
  );

  const resetDraft = useCallback(() => {
    setDraftSubject("");
    setDraftBody("");
    setDraftCc("");
    setDraftBcc("");
    setSelectedTemplateId("");
  }, []);

  return {
    selectedTemplateId,
    setSelectedTemplateId,
    draftSubject,
    setDraftSubject,
    draftBody,
    setDraftBody,
    draftCc,
    setDraftCc,
    draftBcc,
    setDraftBcc,
    resetDraft,
    selectTemplate,
  };
}
