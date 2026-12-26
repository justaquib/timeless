import { useMutation } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import { useState } from "react";
import type { AiCustomizeLabels } from "./AiCustomizeView";
import { AiCustomizeView } from "./AiCustomizeView";
import { useAiSettings } from "../hooks/useAiSettings";
import { customizeMailBody } from "../services/aiApi";

interface AiTaskCustomizeModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (notes: string) => void;
  onOpenSettings: () => void;
  title: string;
  notes: string;
}

export function AiTaskCustomizeModal({
  open,
  onClose,
  onApply,
  onOpenSettings,
  title,
  notes,
}: AiTaskCustomizeModalProps) {
  const settingsQuery = useAiSettings();
  const [jobDescription, setJobDescription] = useState("");
  const [additionalNotes, setAdditionalNotes] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: customizeMailBody,
    onSuccess: (body) => {
      setResult(body);
      setError(null);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : String(err));
      setResult(null);
    },
  });

  if (!open) return null;

  const submit = () => {
    if (!jobDescription.trim()) {
      setError("Paste a job description first.");
      return;
    }
    setError(null);
    mutation.mutate({
      jobDescription: jobDescription.trim(),
      additionalNotes: additionalNotes.trim(),
      context: {
        recipientEmail: "",
        recipientName: "",
        subject: title,
        body: notes,
      },
    });
  };

  const settings = settingsQuery.data;
  const provider = settings?.provider ?? "ollama";
  const requiresKey = settings?.requiresApiKey ?? provider !== "ollama";
  const isConfigured = requiresKey ? Boolean(settings?.apiKeySet) : true;
  const labels: AiCustomizeLabels = {
    intro: "Paste a job description and Timeless will tailor your current task notes to it.",
    context: "Using your current task title and notes as context.",
    actionLabel: "Customize notes",
    actionPendingLabel: "Customizing...",
    resultHeading: "Proposed notes",
    applyLabel: "Use these notes",
  };

  return (
    <AiCustomizeView
      additionalNotes={additionalNotes}
      error={error}
      isConfigured={isConfigured}
      isLoadingSettings={settingsQuery.isLoading}
      isPending={mutation.isPending}
      isTauri={isTauri()}
      jobDescription={jobDescription}
      labels={labels}
      result={result}
      onAdditionalNotesChange={setAdditionalNotes}
      onApply={(body) => {
        onApply(body);
        onClose();
      }}
      onClose={onClose}
      onJobDescriptionChange={setJobDescription}
      onOpenSettings={onOpenSettings}
      onRegenerate={submit}
      onSubmit={submit}
    />
  );
}
