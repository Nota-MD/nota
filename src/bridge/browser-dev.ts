import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";

import adwaitaDarkCss from "@/styles/themes/adwaita/dark.css?raw";
import adwaitaThemeCss from "@/styles/themes/adwaita/theme.css?raw";
import minimalDarkCss from "@/styles/themes/dark/minimal.css?raw";
import githubDarkCss from "@/styles/themes/github/dark.css?raw";
import githubThemeCss from "@/styles/themes/github/theme.css?raw";
import minimalThemeCss from "@/styles/themes/minimal.css?raw";

import { BROWSER_DEFAULT_SETTINGS } from "./browser-dev-settings";
import { mergeSettingsPatch, type SettingsPatch } from "./settings-patch";
import type { AppLang, Settings, TreeNode } from "./types";

interface BrowserDoc {
  id: number;
  path: string | null;
  title: string;
  text: string;
  draft_id: string;
  encoding: string;
  line_ending: string;
  dirty: boolean;
  revision: number;
}

interface BrowserSession {
  open: string[];
  active: string | null;
  recent: string[];
  scroll: Record<string, number>;
  workspace: string | null;
  file: string | null;
  windows: { settings: boolean; about: boolean; debug_log: boolean };
}

const SETTINGS_KEY = "nota.browser.settings";

const BROWSER_DOC_THEMES = [
  { id: "adwaita", name: "Adwaita", builtin: true },
  { id: "adwaita-dark", name: "Adwaita Dark", builtin: true },
  { id: "github", name: "GitHub", builtin: true },
  { id: "github-dark", name: "GitHub Dark", builtin: true },
  { id: "minimal", name: "Minimal (new core)", builtin: true },
  { id: "minimal-dark", name: "Minimal Dark (new core)", builtin: true },
];

const BROWSER_DOC_THEME_CSS: Record<string, string> = {
  adwaita: adwaitaThemeCss,
  "adwaita-dark": `${adwaitaThemeCss}\n${adwaitaDarkCss}`,
  github: githubThemeCss,
  "github-dark": `${githubThemeCss}\n${githubDarkCss}`,
  minimal: minimalThemeCss,
  "minimal-dark": `${minimalThemeCss}\n${minimalDarkCss}`,
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function loadSettings(): Settings {
  try {
    const stored = window.localStorage.getItem(SETTINGS_KEY);
    if (stored) return mergeSettingsPatch<Settings>(
      JSON.parse(BROWSER_DEFAULT_SETTINGS) as Settings,
      JSON.parse(stored) as SettingsPatch,
    );
  } catch {
    // Fall through to defaults when stored browser settings are invalid.
  }
  const settings = JSON.parse(BROWSER_DEFAULT_SETTINGS) as Settings;
  settings.general.onboarding_seen = true;
  settings.files.startup = "new-file";
  settings.document_theme = "adwaita";
  return settings;
}

function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private browsing modes may reject storage writes.
  }
}

function appLanguage(setting: string): AppLang {
  return {
    setting,
    effective: "en",
    display: "English",
    available: [{ tag: "en", label: "English", external: false }],
    entries: {},
    problems: [],
  };
}

function baseName(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  const part = clean.split(/[\\/]/).pop() ?? "";
  return part || "Untitled";
}

export async function installBrowserDevBridge(): Promise<void> {
  let settings = loadSettings();
  let settingsProblem: string | null = null;
  let nextId = 1;
  let readOnly = false;
  let workspace: string | null = null;
  const docs = new Map<number, BrowserDoc>();
  const session: BrowserSession = {
    open: [],
    active: null,
    recent: [],
    scroll: {},
    workspace: null,
    file: null,
    windows: { settings: false, about: false, debug_log: false },
  };

  const createDoc = (text: string, path: string | null, titleHint: string | null): number => {
    const id = nextId++;
    const title = titleHint?.trim() || (path ? baseName(path) : "Untitled");
    docs.set(id, {
      id,
      path,
      title,
      text,
      draft_id: `browser-draft-${id}`,
      encoding: "utf-8",
      line_ending: settings.editor.line_ending ?? "lf",
      dirty: false,
      revision: 1,
    });
    return id;
  };

  const updateDocText = (id: number, text: string): number => {
    const doc = docs.get(id);
    if (!doc) return 0;
    if (doc.text !== text) {
      doc.text = text;
      doc.dirty = true;
      doc.revision += 1;
    }
    return doc.revision;
  };

  const handle = (command: string, args?: Record<string, unknown>): unknown => {
    const arg = (key: string): unknown => args?.[key];
    switch (command) {
      case "nota_settings_get":
        return clone(settings);
      case "nota_settings_problem":
        return settingsProblem;
      case "nota_settings_set": {
        const next = arg("settings") as Settings | undefined;
        if (next) {
          settings = clone(next);
          saveSettings(settings);
        }
        return null;
      }
      case "nota_settings_patch": {
        const patch = (arg("patch") ?? {}) as SettingsPatch;
        settings = mergeSettingsPatch<Settings>(settings, patch);
        saveSettings(settings);
        return clone(settings);
      }
      case "nota_settings_reset": {
        settings = loadSettings();
        settings.general.onboarding_seen = true;
        saveSettings(settings);
        return clone(settings);
      }
      case "nota_settings_complete_onboarding": {
        settings.general.onboarding_seen = true;
        saveSettings(settings);
        return clone(settings);
      }
      case "nota_settings_open_dir":
        return "browser://settings";
      case "nota_app_lang":
        return appLanguage(settings.general.language ?? "auto");
      case "nota_app_lang_for":
        return appLanguage(String(arg("setting") ?? "auto"));
      case "nota_distribution_onboarding":
        return { mode: "none", title: "", body: "" };
      case "nota_distribution_legal":
        return { name: "", copyright: "", license: "", license_text: "" };
      case "nota_distribution_branding":
        return { name: "Nota", url: "", tagline: "" };
      case "nota_frontend_ready":
        return null;
      case "nota_startup_file":
        return null;
      case "nota_doc_new":
        return docs.size === 0
          ? createDoc(
              "# Nota Browser Preview\n\nThis is the local browser preview.\n\n- Markdown editing works here\n- Changes stay in browser memory\n\n**Bold**, *italic*, `code`, and $x^2$ render in the editor.\n",
              null,
              null,
            )
          : createDoc("", null, null);
      case "nota_doc_new_with_text":
        return createDoc(
          String(arg("text") ?? ""),
          null,
          typeof arg("titleHint") === "string" ? arg("titleHint") as string : null,
        );
      case "nota_doc_open": {
        const path = String(arg("path") ?? "");
        if (!path) throw new Error("Missing document path");
        return createDoc("", path, null);
      }
      case "nota_doc_sync":
        return updateDocText(Number(arg("id")), String(arg("text") ?? ""));
      case "nota_doc_settle":
        return updateDocText(Number(arg("id")), String(arg("text") ?? ""));
      case "nota_doc_cursor":
      case "nota_doc_set_active":
      case "nota_doc_set_read_only":
        if (command === "nota_doc_set_read_only") readOnly = Boolean(arg("readOnly"));
        return null;
      case "nota_doc_save": {
        const id = Number(arg("id"));
        const doc = docs.get(id);
        const path = typeof arg("path") === "string" ? arg("path") as string : null;
        if (doc) {
          if (path) {
            doc.path = path;
            doc.title = baseName(path);
          }
          doc.dirty = false;
          return doc.path ?? `${doc.title}.md`;
        }
        return path ?? "Untitled.md";
      }
      case "nota_doc_rename": {
        const id = Number(arg("id"));
        const doc = docs.get(id);
        const name = String(arg("name") ?? "");
        if (!doc) return name;
        doc.title = name;
        if (doc.path) {
          const parent = doc.path.replace(/[\\/][^\\/]*$/, "");
          doc.path = parent ? `${parent}/${name}` : name;
        }
        return doc.path ?? name;
      }
      case "nota_doc_move": {
        const id = Number(arg("id"));
        const doc = docs.get(id);
        const dir = String(arg("dir") ?? "");
        if (doc) doc.path = dir ? `${dir}/${doc.title}` : doc.title;
        return doc?.path ?? dir;
      }
      case "nota_doc_close":
      case "nota_doc_delete":
        docs.delete(Number(arg("id")));
        return null;
      case "nota_doc_get":
        return clone(docs.get(Number(arg("id"))) ?? null);
      case "nota_doc_list":
        return Array.from(docs.values()).map((doc) => clone(doc));
      case "nota_doc_reload":
        return clone(docs.get(Number(arg("id"))) ?? null);
      case "nota_doc_disk_text":
        return docs.get(Number(arg("id")))?.text ?? "";
      case "nota_doc_has_unsaved":
        return Array.from(docs.values()).some((doc) => doc.dirty);
      case "nota_session_get":
        return clone({ ...session, workspace });
      case "nota_session_set_open": {
        session.open = Array.isArray(arg("open")) ? [...(arg("open") as string[])] : [];
        session.active = typeof arg("active") === "string" ? arg("active") as string : null;
        return null;
      }
      case "nota_session_set_scroll": {
        const path = String(arg("path") ?? "");
        const ratio = Number(arg("ratio") ?? 0);
        if (path) session.scroll[path] = ratio;
        return null;
      }
      case "nota_session_set_windows":
      case "nota_session_forget_recent":
      case "nota_session_clear":
        return null;
      case "nota_session_file":
        return session.file;
      case "nota_workspace_get":
        return workspace;
      case "nota_workspace_open":
        workspace = String(arg("path") ?? "");
        return workspace;
      case "nota_workspace_close":
        workspace = null;
        return null;
      case "nota_workspace_tree":
        return [] as TreeNode[];
      case "nota_workspace_excerpts":
        return [];
      case "nota_window_show_main":
      case "nota_window_set_titlebar_color":
      case "nota_window_open_devtools":
      case "nota_window_open_debug_log":
      case "nota_window_open_new":
      case "nota_window_picker_mode":
      case "nota_window_transfer":
      case "nota_window_ack_transfer":
      case "nota_window_open_settings":
      case "nota_window_request_update_install":
      case "nota_window_prepare_settings":
      case "nota_window_hide_settings":
      case "nota_window_open_about":
      case "nota_window_prepare_about":
      case "nota_window_hide_about":
      case "nota_quit":
      case "nota_watch_sync":
      case "nota_webview_scroll_hard":
      case "nota_webview_notify_ime_cursor":
      case "nota_debug_log_write":
      case "nota_native_menu_apply":
        return command === "nota_native_menu_apply" ? true : null;
      case "nota_window_registry_snapshot":
        return { id: 1, ids: [1], pickerActive: false };
      case "nota_window_take_transfer":
        return null;
      case "nota_debug_log_read":
        return { text: "", offset: 0, reset: false };
      case "nota_update_check":
        return {
          currentVersion: "0.24.0-unstable",
          latestVersion: "0.24.0-unstable",
          packageKind: "unknown",
          available: false,
          canInstall: false,
          installBlocker: null,
          releaseUrl: "",
          notes: "",
          assetName: null,
          installCommand: "",
        };
      case "nota_update_install":
        return { message: "", restartRequired: false, delegated: false };
      case "nota_update_cancel":
        return null;
      case "nota_doc_themes":
        return BROWSER_DOC_THEMES;
      case "nota_doc_theme_css": {
        const id = String(arg("id") ?? "");
        return BROWSER_DOC_THEME_CSS[id] ?? "";
      }
      case "nota_ui_style_css":
        return "";
      case "nota_doc_themes_open_dir":
      case "nota_ui_styles_open_dir":
        return "browser://themes";
      case "nota_ui_styles":
        return [
          { id: "adwaita", builtin: true },
          { id: "adwaita-dark", builtin: true },
          { id: "macos", builtin: true },
          { id: "windows", builtin: true },
        ];
      case "nota_plugins_list":
      case "nota_plugin_panels":
      case "nota_plugin_menus":
      case "nota_plugin_trust_list":
      case "nota_plugin_updates":
        return [];
      case "nota_plugin_review":
        return null;
      case "nota_plugin_find_command":
        return null;
      case "nota_plugin_review_open":
      case "nota_plugin_review_close":
        return null;
      case "nota_plugin_setting_set":
      case "nota_plugin_set_enabled":
        return null;
      case "nota_plugin_trust":
      case "nota_plugin_trust_remove":
      case "nota_plugin_trust_rename":
        return null;
      case "nota_draft_save":
        return true;
      case "nota_draft_list":
        return [];
      case "nota_draft_discard":
      case "nota_draft_discard_document":
        return null;
      case "nota_spell_check":
      case "nota_spell_suggest":
        return [];
      case "nota_spell_dictionaries":
        return [{ tag: "en", name: "English", path: "", words: 0 }];
      case "nota_webview_spellcheck_get":
        return { on: false, languages: [] };
      case "nota_webview_spellcheck_set":
        return false;
      case "nota_webview_spellcheck_languages_set":
        return [];
      case "nota_image_data_url":
        return "";
      case "nota_picker_places":
        return [];
      case "nota_picker_list":
        return [];
      case "nota_picker_create_dir":
        return "";
      case "nota_dialog_native":
      case "nota_dialog_text_file":
        return null;
      case "nota_paths_kind":
        return (Array.isArray(arg("paths")) ? arg("paths") as string[] : []).map(() => "missing");
      case "nota_export_write":
        return String(arg("path") ?? "");
      case "nota_dev_bridge_status":
        return { enabled: false, running: false, port: 0, whitelist: [], clients: [] };
      case "plugin:event|listen":
        return 0;
      default:
        return null;
    }
  };

  mockWindows("main");
  mockIPC((command, args) => handle(command, args as Record<string, unknown> | undefined), {
    shouldMockEvents: true,
  });
  void readOnly;
}
