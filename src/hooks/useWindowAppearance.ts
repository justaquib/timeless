import { useEffect } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Appearance } from "../domain/preferences";
import { usePreferencesStore } from "../store/preferencesStore";

export function useWindowAppearance(): Appearance {
  const appearance = usePreferencesStore((state) => state.appearance);

  useEffect(() => {
    if (!isTauri()) return;
    const window = getCurrentWindow();
    void window.setBackgroundColor(appearance === "dark" ? "#0a0a0a" : "#f5f6fa").catch((error: unknown) => {
      console.error("Could not update the desktop title bar color:", error);
    });
    void window.setTheme(appearance).catch((error: unknown) => {
      console.error("Could not update the desktop title bar theme:", error);
    });
  }, [appearance]);

  return appearance;
}
