export const DEFAULT_AI_PROVIDER = "ollama";
export const DEFAULT_OLLAMA_MODEL = "llama3";
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-2.5-flash-lite";
export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";

export type AiProvider = "ollama" | "openai" | "gemini";

export interface PublicAiSettings {
  provider: AiProvider;
  apiKeySet: boolean;
  baseUrl: string;
  primaryModel: string;
  fallbackModel: string;
  requiresApiKey: boolean;
}

export interface AiSettingsInput {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  primaryModel: string;
  fallbackModel: string;
}

export interface AiCustomizeContext {
  recipientName: string;
  recipientEmail: string;
  subject: string;
  body: string;
}

export interface AiCustomizeRequest {
  jobDescription: string;
  additionalNotes: string;
  context: AiCustomizeContext;
}

export function providerLabel(provider: AiProvider): string {
  switch (provider) {
    case "ollama":
      return "Ollama (local · no API key)";
    case "openai":
      return "OpenAI-compatible";
    case "gemini":
      return "Google Gemini";
  }
}

export function providerDefaultBaseUrl(provider: AiProvider): string {
  switch (provider) {
    case "openai":
      return "https://api.openai.com/v1";
    case "ollama":
      return "http://localhost:11434";
    case "gemini":
      return "";
  }
}

export function providerDefaultModels(provider: AiProvider): [string, string] {
  switch (provider) {
    case "gemini":
      return [DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL];
    case "openai":
      return [DEFAULT_OPENAI_MODEL, DEFAULT_OPENAI_MODEL];
    default:
      return [DEFAULT_OLLAMA_MODEL, ""];
  }
}