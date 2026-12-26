import { useMutation } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import { useState } from "react";
import type { AiCustomizeContext } from "../domain/ai";
import { providerLabel } from "../domain/ai";
import { useAiSettings } from "../hooks/useAiSettings";
import { customizeMailBody } from "../services/aiApi";
import { AiCustomizeView } from "./AiCustomizeView";
import type { AiCustomizeLabels } from "./AiCustomizeView";

interface AiCustomizeModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (body: string) => void;
  onOpenSettings: () => void;
  context: AiCustomizeContext;
}

export function AiCustomizeModal({
  open,
  onClose,
  onApply,
  onOpenSettings,
  context,
}: AiCustomizeModalProps) {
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
      context,
    });
  };

  const recipientLabel = context.recipientName || context.recipientEmail || "your contacts";
  const settings = settingsQuery.data;
  const provider = settings?.provider ?? "ollama";
  const requiresKey = settings?.requiresApiKey ?? provider !== "ollama";
  const isConfigured = requiresKey ? Boolean(settings?.apiKeySet) : true;
  const labels: AiCustomizeLabels = {
    intro: "Paste a job description and Timeless will tailor your current message to it.",
    context: `Provider: ${providerLabel(provider)} · Using your current draft and ${recipientLabel} as context.`,
    actionLabel: "Customize body",
    actionPendingLabel: "Customizing...",
    resultHeading: "Proposed body",
    applyLabel: "Use this body",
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
