import { useEffect, useState, type FormEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { toast } from "react-toastify";
import type { AiProvider } from "../domain/ai";
import {
  providerDefaultBaseUrl,
  providerDefaultModels,
} from "../domain/ai";
import { useAiSettings, useSaveAiSettings } from "../hooks/useAiSettings";
import { AiSettingsView } from "./AiSettingsView";

export function AiSettingsSection() {
  const settingsQuery = useAiSettings();
  const saveMutation = useSaveAiSettings();
  const [provider, setProvider] = useState<AiProvider>("ollama");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [primaryModel, setPrimaryModel] = useState("llama3");
  const [fallbackModel, setFallbackModel] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialized || !settingsQuery.data) return;
    const [primary, fallback] = providerDefaultModels(settingsQuery.data.provider);
    setProvider(settingsQuery.data.provider);
    setApiKey("");
    setBaseUrl(settingsQuery.data.baseUrl);
    setPrimaryModel(primary);
    setFallbackModel(fallback);
    setInitialized(true);
  }, [initialized, settingsQuery.data]);

  const settings = saveMutation.data ?? settingsQuery.data;
  const requiresApiKey = settings?.requiresApiKey ?? provider !== "ollama";
  const isConfigured = Boolean(settings?.apiKeySet || !requiresApiKey);

  const handleProviderChange = (next: AiProvider) => {
    const [primary, fallback] = providerDefaultModels(next);
    setProvider(next);
    setBaseUrl(providerDefaultBaseUrl(next));
    setPrimaryModel(primary);
    setFallbackModel(fallback);
    setError(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (requiresApiKey && !apiKey.trim() && !isConfigured) {
      setError("Enter an API key.");
      return;
    }
    if (!primaryModel.trim()) {
      setError("Enter a model name.");
      return;
    }

    saveMutation.mutate(
      {
        provider,
        apiKey,
        baseUrl: baseUrl.trim(),
        primaryModel: primaryModel.trim(),
        fallbackModel: fallbackModel.trim(),
      },
      {
        onSuccess: (saved) => {
          setApiKey("");
          setBaseUrl(saved.baseUrl);
          setPrimaryModel(saved.primaryModel);
          setFallbackModel(saved.fallbackModel);
          setProvider(saved.provider);
          toast.success("AI settings saved.");
        },
        onError: (err) => {
          setError(err instanceof Error ? err.message : String(err));
        },
      },
    );
  };

  return (
    <AiSettingsView
      apiKey={apiKey}
      baseUrl={baseUrl}
      error={error}
      fallbackModel={fallbackModel}
      isConfigured={isConfigured}
      isLoading={settingsQuery.isLoading}
      isSaving={saveMutation.isPending}
      isTauri={isTauri()}
      primaryModel={primaryModel}
      provider={provider}
      onApiKeyChange={(value) => {
        setApiKey(value);
        setError(null);
      }}
      onBaseUrlChange={(value) => {
        setBaseUrl(value);
        setError(null);
      }}
      onFallbackModelChange={(value) => {
        setFallbackModel(value);
        setError(null);
      }}
      onPrimaryModelChange={(value) => {
        setPrimaryModel(value);
        setError(null);
      }}
      onProviderChange={handleProviderChange}
      onSubmit={handleSubmit}
    />
  );
}