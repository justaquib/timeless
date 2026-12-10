import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { toast } from "react-toastify";
import { GmailLoginScreen } from "./components/GmailLoginScreen";
import { SplashScreen } from "./components/SplashScreen";
import { WorkspaceApp } from "./components/WorkspaceApp";
import { useGmailAuth } from "./hooks/useGmailAuth";
import { useWindowAppearance } from "./hooks/useWindowAppearance";
import { usePreferencesStore } from "./store/preferencesStore";

export function App() {
  const [splashComplete, setSplashComplete] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const musicEnabled = usePreferencesStore((state) => state.splashMusicEnabled);
  const demoMode = !isTauri() && new URLSearchParams(window.location.search).get("demo") === "1";
  useWindowAppearance();
  const gmailAuth = useGmailAuth();

  if (!splashComplete) {
    return <SplashScreen musicEnabled={musicEnabled} onComplete={() => setSplashComplete(true)} />;
  }

  if (isTauri() && !gmailAuth.account && !offlineMode) {
    return (
      <GmailLoginScreen
        error={gmailAuth.signInError}
        loading={gmailAuth.isLoading}
        loadError={gmailAuth.loadError}
        onContinueWithoutGmail={() => setOfflineMode(true)}
        onSignIn={() => void gmailAuth.signIn()}
        signingIn={gmailAuth.signingIn}
      />
    );
  }

  return (
    <WorkspaceApp
      demoMode={demoMode}
      gmailAccount={gmailAuth.account?.email}
      gmailName={gmailAuth.account?.name}
      gmailPicture={gmailAuth.account?.picture}
      onConnectGmail={() => setOfflineMode(false)}
      onSignOut={() => {
        void gmailAuth.signOut().catch((error: unknown) => toast.error(String(error)));
      }}
    />
  );
}

export default App;
