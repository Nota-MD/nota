import { useCallback, useEffect, useRef, useState } from "react";

import { api, events, on, type Settings, type SettingsPatch } from "@/bridge/ipc";
import { mergeSettingsPatch } from "@/bridge/settings-patch";
import { distribution } from "@/distribution";
import { applyLanguage, useT } from "@/i18n";
import { AboutDialog } from "@/ui/AboutDialog";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { FirstRunGuide } from "@/ui/FirstRunGuide";
import { LanguageDevLayer } from "@/ui/LanguageDevLayer";
import { Toasts } from "@/ui/Toasts";
import { useAppearance } from "@/ui/useAppearance";
import { useNativeTitlebarColor } from "@/ui/useNativeTitlebarColor";
import { useDocThemeInventory } from "@/ui/useDocThemeInventory";
import { useToasts } from "@/ui/useToasts";
import { useUiStyles } from "@/ui/useUiStyles";
import { aboutPageFromParam } from "@/ui/useDialogs";

export function AboutWindow() {
  const t = useT();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toasts, toast, dismiss } = useToasts();
  const { refresh: refreshThemes } = useDocThemeInventory();
  useUiStyles(settings, () => {}, refreshThemes, false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const language = await api.appLang().catch(() => null);
        if (language) applyLanguage(language.effective, language.entries);
        const current = await api.settings.get();
        if (alive) setSettings(current);
      } catch (reason) {
        if (alive) setError(String(reason));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | null = null;
    void on<Settings>(events.settingsChanged, (next) => {
      if (alive) setSettings(next);
    }).then((stop) => {
      if (alive) unlisten = stop;
      else stop();
    });
    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  const settingsRef = useRef<Settings | null>(null);
  settingsRef.current = settings;
  const settingsWriteQueue = useRef<Promise<void>>(Promise.resolve());
  const updateSettings = useCallback((patch: SettingsPatch) => {
    const current = settingsRef.current;
    if (!current) return Promise.resolve();
    setSettings((value) =>
      value ? mergeSettingsPatch<Settings>(value, patch) : mergeSettingsPatch<Settings>(current, patch),
    );
    const task = settingsWriteQueue.current.then(async () => {
      const saved = await api.settings.patch(patch);
      settingsRef.current = saved;
      setSettings(saved);
    });
    settingsWriteQueue.current = task.catch(() => {});
    return task;
  }, []);

  useAppearance(settings, updateSettings);
  useNativeTitlebarColor(
    "ui",
    `${settings?.ui_style ?? ""}|${settings?.ui_mode ?? ""}|${settings?.appearance.accent ?? ""}`,
  );

  if (error) {
    return (
      <div className="settings-window-error">
        <p>{t("Could not open About {0}.", distribution.identity.productName)}</p>
        <code>{error}</code>
      </div>
    );
  }
  if (!settings) return null;

  return (
    <ErrorBoundary>
      <>
        {guideOpen ? (
          <FirstRunGuide presentation="full" onDone={() => setGuideOpen(false)} />
        ) : (
          <AboutDialog
            presentation="full"
            standalone
            initialPage={aboutPageFromParam(
              new URLSearchParams(window.location.search).get("page"),
            )}
            onClose={() => void api.window.hideAbout()}
            onOpenGuide={() => setGuideOpen(true)}
            debugMode={settings.general.debug_mode}
            onSetDebugMode={(debug_mode) =>
              void updateSettings({ general: { debug_mode } })
            }
          />
        )}
        <LanguageDevLayer settings={settings} reportError={(message) => toast(message, "error")} />
        <Toasts
          items={toasts}
          onDismiss={dismiss}
          position={settings.updates.notification_position}
          tabbarVisible={false}
          statusbarVisible={false}
        />
      </>
    </ErrorBoundary>
  );
}
