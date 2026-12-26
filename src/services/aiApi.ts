import { invoke, isTauri } from "@tauri-apps/api/core";
import type {
  AiCustomizeRequest,
  AiSettingsInput,
  PublicAiSettings,
} from "../domain/ai";

export function getAiSettings() {
  return isTauri()
    ? invoke<PublicAiSettings>("get_ai_settings")
    : Promise.resolve(null);
}

export function saveAiSettings(settings: AiSettingsInput) {
  return invoke<PublicAiSettings>("save_ai_settings", { settings });
}

export function customizeMailBody(request: AiCustomizeRequest) {
  return invoke<string>("customize_mail_body", { request });
}