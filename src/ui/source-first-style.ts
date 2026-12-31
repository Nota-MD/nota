import { pageNonce } from "@nota-md/core/inline-style";
import rawCss from "@nota-md/kulangsu/editor.css?raw";

const STYLE_ID = "kulangsu-source-first-core-style";

function splitSelectors(header: string): string[] {
  const selectors: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of header) {
    if (char === "(" || char === "[") depth += 1;
    if (char === ")" || char === "]") depth = Math.max(0, depth - 1);
    if (char === "," && depth === 0) {
      selectors.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) selectors.push(current);
  return selectors;
}

function scopeSelector(selector: string): string | null {
  const value = selector.trim();
  if (!value) return null;
  if (/^(html|body)(\b|$)/.test(value)) return null;
  if (
    value.includes(".auto-suggest") || value.includes(".ne-lang-icon") ||
    value.includes(".ne-math-suggest") || value.includes(".ne-emoji-suggest") ||
    value.includes(".ne-math-preview") || value.includes(".ne-image-menu")
  ) {
    return value;
  }
  if (value === ":root") return ".ne-editor";
  if (value.startsWith(":root")) return `.ne-editor${value.slice(5)}`;
  if (value.startsWith("#write")) return `.ne-editor#write${value.slice(6)}`;
  return `.ne-editor ${value}`;
}

function transformRules(css: string): string {
  let output = "";
  let index = 0;
  while (index < css.length) {
    while (index < css.length && /\s/.test(css[index]!)) index += 1;
    if (index >= css.length) break;
    if (css.startsWith("/*", index)) {
      const end = css.indexOf("*/", index + 2);
      index = end < 0 ? css.length : end + 2;
      continue;
    }
    let brace = -1;
    let quote = "";
    for (let cursor = index; cursor < css.length; cursor += 1) {
      const char = css[cursor]!;
      if (quote) {
        if (char === "\\") cursor += 1;
        else if (char === quote) quote = "";
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        continue;
      }
      if (char === "{") {
        brace = cursor;
        break;
      }
      if (char === ";") break;
    }
    if (brace < 0) {
      const semi = css.indexOf(";", index);
      const end = semi < 0 ? css.length : semi + 1;
      output += css.slice(index, end);
      index = end;
      continue;
    }
    const header = css.slice(index, brace).trim();
    let depth = 1;
    let cursor = brace + 1;
    quote = "";
    while (cursor < css.length && depth > 0) {
      const char = css[cursor]!;
      if (quote) {
        if (char === "\\") cursor += 1;
        else if (char === quote) quote = "";
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === "{") {
        depth += 1;
      } else if (char === "}") {
        depth -= 1;
      }
      cursor += 1;
    }
    const body = css.slice(brace + 1, cursor - 1);
    if (header.startsWith("@media") || header.startsWith("@supports") ||
      header.startsWith("@layer")) {
      output += `${header} {\n${transformRules(body)}\n}\n`;
    } else if (header.startsWith("@")) {
      output += `${header} {${body}}\n`;
    } else {
      const selectors = splitSelectors(header)
        .map(scopeSelector)
        .filter((item): item is string => Boolean(item));
      if (selectors.length > 0) {
        output += `${selectors.join(", ")} {${body}}\n`;
      }
    }
    index = cursor;
  }
  return output;
}

export function scopedCoreCss(): string {
  return transformRules(rawCss);
}

const EDITOR_ROOT_LAYOUT_CSS = `
.editor-pane:not(.editor-pane-source) .editor-mount.ne-editor {
  display: block;
  height: auto;
  min-height: 100%;
}
`;

const THEME_BRIDGE_CSS = `
.ne-editor {
  color: var(--doc-fg, var(--fg, #202124));
  background-color: var(--doc-bg, var(--bg, #ffffff));
  --text-color: var(--doc-fg, var(--fg, #202124));
  --bg-color: var(--doc-bg, var(--bg, #ffffff));
  --primary-color: var(--accent, var(--doc-fg, var(--fg, #428bca)));
  --control-text-color: var(--fg-muted, var(--doc-fg, var(--fg, #6b7280)));
  --monospace: var(--font-mono, "Lucida Console", Consolas, monospace);
}
html[data-editor-font-size="custom"] .ne-editor#write,
html[data-doc-font-size="custom"] .ne-editor#write {
  font-size: var(--doc-font-size, 1em) !important;
}
`;

export function ensureSourceFirstStyles(): void {
  const nonce = pageNonce(document);
  const existing = document.getElementById(STYLE_ID);
  if (existing instanceof HTMLStyleElement) {
    if (!nonce || existing.nonce === nonce) return;
    existing.remove();
  }
  const style = document.createElement("style");
  style.id = STYLE_ID;
  if (nonce) style.nonce = nonce;
  style.setAttribute("data-kulangsu-source-first", "true");
  style.textContent = `${scopedCoreCss()}\n${THEME_BRIDGE_CSS}\n${EDITOR_ROOT_LAYOUT_CSS}`;
  // Document themes must stay able to override the core defaults and bridge.
  const themeStyle = document.getElementById("nota-doc-theme");
  if (themeStyle?.parentNode) themeStyle.parentNode.insertBefore(style, themeStyle);
  else document.head.append(style);
}
