import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isTauri } from "@tauri-apps/api/core";
import type { AiSettingsInput } from "../domain/ai";
import { getAiSettings, saveAiSettings } from "../services/aiApi";

export const aiSettingsQueryKey = ["ai-settings"] as const;

export function useAiSettings() {
  return useQuery({
    queryKey: aiSettingsQueryKey,
    queryFn: getAiSettings,
    enabled: isTauri(),
    retry: false,
  });
}

export function useSaveAiSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: AiSettingsInput) => saveAiSettings(settings),
    onSuccess: (settings) => {
      queryClient.setQueryData(aiSettingsQueryKey, settings);
    },
  });
}