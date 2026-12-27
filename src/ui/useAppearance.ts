


























import { useEffect } from "react";

import type { Settings, SettingsPatch } from "@/bridge/ipc";
import { applyTheme } from "@/styles/applyTheme";
import { useZoom, type ZoomActions } from "@/ui/useZoom";

export function useAppearance(
  settings: Settings | null,
  updateSettings: (patch: SettingsPatch) => Promise<void>,
): ZoomActions {
  useEffect(() => {



    if (settings) return applyTheme(settings);
  }, [settings]);




  //


  //





  return useZoom(settings, updateSettings);
}
