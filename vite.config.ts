import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

import {
  bundledUiStyle,
  platformUiCssPlugin,
} from "./tools/platform-theme.mjs";
import { woff2OnlyFonts } from "./tools/woff2-fonts";

// Tauri uses a fixed development port referenced by `devUrl`.
const host = process.env.TAURI_DEV_HOST;

const distributionProfile = (() => {
  const path =
    process.env.NOTA_DISTRIBUTION_PROFILE ??
    fileURLToPath(
      new URL("./distributions/official/distribution.json", import.meta.url),
    );
  return JSON.parse(readFileSync(path, "utf8"));
})();

const buildPlatform =
  process.env.NOTA_BUILD_PLATFORM ?? `${process.platform}-${process.arch}`;

const bundledUiStyleId =
  process.env.NOTA_UI_STYLE?.trim() ||
  bundledUiStyle(distributionProfile.branding?.uiStyle, buildPlatform);

export default defineConfig({
  plugins: [
    {
      name: "nota-root-entry",
      configureServer(server) {
        const coreRoot = fileURLToPath(new URL("../nota-core/src", import.meta.url));
        server.watcher.add(coreRoot);
        server.watcher.on("change", (file) => {
          if (file.startsWith(coreRoot)) server.ws.send({ type: "full-reload" });
        });
        server.middlewares.use((request, _response, next) => {
          if (request.url === "/" || request.url === "/index.html") {
            request.url = "/windows/index.html";
          }
          next();
        });
      },
    },
    platformUiCssPlugin(bundledUiStyleId),
    react(),
    woff2OnlyFonts(),
  ],

  // Windows serves bundled assets through `http://tauri.localhost`. A relative
  // base resolves entry HTML, static assets and lazy chunks from the page.
  base: "./",

  resolve: {
    // Core is consumed as an ESM package and may be linked during development.
    // Force one state/view/Milkdown instance so CodeMirror instanceof checks
    // remain valid in source mode and embedded source editors.
    dedupe: [
      "@codemirror/state",
      "@codemirror/view",
      "@codemirror/language",
      "@codemirror/commands",
      "@codemirror/autocomplete",
      "@codemirror/lang-markdown",
      "@codemirror/lang-yaml",
      "@lezer/highlight",
      "@milkdown/kit",
      "@milkdown/prose",
      "@milkdown/plugin-prism",
      "prosemirror-view",
    ],
    // `@/...` maps to `src/...`. Keep this aligned with `tsconfig.json` paths.
    alias: [
      {
        find: "@nota-editor-core",
        replacement: fileURLToPath(new URL("../nota-core/src/index.ts", import.meta.url)),
      },
      {
        find: "@",
        replacement: fileURLToPath(new URL("./src", import.meta.url)),
      },
    ],
  },

  // Fail when the fixed port is occupied instead of selecting another port that
  // `devUrl` does not target.
  clearScreen: false,
  server: {
    port: 5273,
    strictPort: true,
    host: host || "::",
    hmr: host ? { protocol: "ws", host, port: 5274 } : undefined,
    watch: {
      // Cargo watches `src-tauri`; Vite does not.
      ignored: ["**/src-tauri/**"],
    },
    fs: {
      allow: [
        fileURLToPath(new URL(".", import.meta.url)),
        fileURLToPath(new URL("../nota-core", import.meta.url)),
      ],
    },
  },

  // Target syntax supported by WebKitGTK 4.1 so older WebViews do not fail.
  build: {
    target: "es2021",
    minify: process.env.TAURI_ENV_DEBUG ? false : "esbuild",
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    assetsInlineLimit(filePath) {
      if (filePath.replaceAll("\\", "/").includes("/src/assets/icons/")) {
        return false;
      }
      return undefined;
    },
    manifest:
      !!process.env.NOTA_HARDENING &&
      process.env.NOTA_HARDENING !== "none",
    // Settings and KaTeX are lazy modules. Avoid Vite's modulepreload wrapper,
    // which can fail under the Windows custom protocol. Native dynamic import
    // already loads dependencies in parallel.
    modulePreload: false,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./windows/index.html", import.meta.url)),
        about: fileURLToPath(new URL("./windows/about.html", import.meta.url)),
        settings: fileURLToPath(new URL("./windows/settings.html", import.meta.url)),
        debugLog: fileURLToPath(new URL("./windows/debug-log.html", import.meta.url)),
      },
    },
  },
  define: {
    __NOTA_DISTRIBUTION__: JSON.stringify(
      (() => {
        const profile = distributionProfile;
        const resources = profile.resources ?? {};
        return {
          schemaVersion: profile.schemaVersion,
          kind: profile.kind,
          id: profile.id,
          identity: profile.identity,
          branding: profile.branding,
          defaults: profile.defaults,
          legal: profile.legal,
          updates: profile.updates,
          onboarding: profile.onboarding,
          resources,
        };
      })(),
    ),
    __NOTA_UI_STYLES__: JSON.stringify([bundledUiStyleId]),
  },
});
