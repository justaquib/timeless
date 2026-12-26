import { usePreferencesStore } from "../store/preferencesStore";
import { PreferencesView } from "./PreferencesView";

export function PreferencesContainer({
  onConfigureScheduler,
}: {
  onConfigureScheduler: (url: string, apiKey: string) => Promise<void>;
}) {
  const appearance = usePreferencesStore((state) => state.appearance);
  const dailyLimits = usePreferencesStore((state) => state.dailyLimits);
  const splashMusicEnabled = usePreferencesStore((state) => state.splashMusicEnabled);
  const emailSignature = usePreferencesStore((state) => state.emailSignature);
  const autoIncludeSignature = usePreferencesStore((state) => state.autoIncludeSignature);
  const setAppearance = usePreferencesStore((state) => state.setAppearance);
  const setDailyLimit = usePreferencesStore((state) => state.setDailyLimit);
  const setSplashMusicEnabled = usePreferencesStore((state) => state.setSplashMusicEnabled);
  const setEmailSignature = usePreferencesStore((state) => state.setEmailSignature);
  const setAutoIncludeSignature = usePreferencesStore((state) => state.setAutoIncludeSignature);

  return (
    <PreferencesView
      appearance={appearance}
      dailyLimits={dailyLimits}
      emailSignature={emailSignature}
      autoIncludeSignature={autoIncludeSignature}
      onAppearanceChange={setAppearance}
      onDailyLimitChange={setDailyLimit}
      onEmailSignatureChange={setEmailSignature}
      onAutoIncludeSignatureChange={setAutoIncludeSignature}
      onSplashMusicChange={setSplashMusicEnabled}
      splashMusicEnabled={splashMusicEnabled}
      onConfigureScheduler={onConfigureScheduler}
    />
  );
}
