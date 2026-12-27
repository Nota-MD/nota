import type {
  CommandPayload, EditorCommand, EditorHandle, SelectionContent,
} from "@nota-md/core/editor/create";
import type { SelectionSnapshot } from "@nota-md/core/editor/caret-snapshot";
import type { BlockKind, CommandState } from "@nota-md/core/editor/command-state";
import type { FindOptions, FindStatus } from "@nota-md/core/editor/find";
import type { EditorSelectionRange } from "@nota-md/core/editor/selection-range";
import type { WritingMode } from "@nota-md/core/editor/writing-modes";
import {
  clipboardHtmlFromElement, createEditor, documentProfileFromMarkdown,
  findDocumentMatches, lexInline, parseDocument, resolveImagePathForInsert,
  serializeDocument,
  type BlockNode, type EditorHandle as CoreHandle, type SearchOptions,
} from "@nota-editor-core";
import { api, type ImageSourceArg } from "@/bridge/ipc";
import { openUrl, revealItemInDir } from "@/bridge/platform";
import { ensureSourceFirstStyles } from "@/ui/source-first-style";
import type { WysiwygParameter } from "@/ui/pane-editors";
import { pathDirectory } from "@/ui/file-picker";
import { t } from "@/i18n";

async function fileBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const block = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += block) {
    binary += String.fromCharCode(...bytes.subarray(index, index + block));
  }
  return btoa(binary);
}

function dataUrlParts(src: string): { data: string; ext?: string } | null {
  const match = /^data:([^;,]+)?(?:;base64)?,(.*)$/s.exec(src);
  if (!match) return null;
  const mime = match[1] ?? "image/png";
  const ext = mime.split("/")[1]?.replace("+xml", "") ?? undefined;
  if (/;base64/i.test(src.slice(0, src.indexOf(",")))) {
    return { data: match[2] ?? "", ...(ext ? { ext } : {}) };
  }
  return null;
}

function contextImageSource(image: {
  src: string;
  absolutePath?: string;
}): ImageSourceArg | null {
  if (image.absolutePath) return { kind: "path", path: image.absolutePath };
  if (/^data:/i.test(image.src)) {
    const parts = dataUrlParts(image.src);
    return parts ? { kind: "base64", ...parts } : null;
  }
  if (/^(?:https?|ftp):/i.test(image.src)) {
    return { kind: "url", url: image.src };
  }
  return image.src ? { kind: "path", path: image.src } : null;
}

function normalizeLocalTarget(path: string): string {
  return path.replaceAll("\\", "/");
}

function documentStem(documentPath?: string | null): string {
  if (!documentPath) return "";
  const name = documentPath.split(/[\\/]/).pop() ?? "";
  return name.replace(/\.[^.]+$/, "");
}

function copyToDestination(
  target: string,
  documentDir: string | undefined,
  stem: string,
  sourcePath: string,
): string | null {
  const expanded = target
    .replace(/\$\(filename\)/g, stem)
    .replace(/\$\{filename\}/g, stem)
    .trim();
  if (!expanded) return null;
  const absolute = /^(?:[A-Za-z]:[\\/]|[\\/])/.test(expanded);
  if (!absolute && !documentDir) return null;
  const directory = absolute
    ? expanded.replace(/\\/g, "/")
    : `${documentDir!.replace(/\\/g, "/").replace(/\/+$/, "")}/${expanded.replace(/\\/g, "/")}`;
  const name = sourcePath.split(/[\\/]/).pop() ?? "image.png";
  return `${directory.replace(/\/+$/, "")}/${name}`;
}

type ReviewArgs = Parameters<EditorHandle["setReview"]>;
type VimArgs = Parameters<EditorHandle["setVimInput"]>;

function blockKind(block: BlockNode | undefined): BlockKind {
  if (!block) return "text";
  if (block.type === "heading") {
    const level = Number(block.attrs.level ?? 1);
    return (`h${Math.max(1, Math.min(6, level))}`) as BlockKind;
  }
  if (block.type === "quote") return "quote";
  if (block.type === "listItem") {
    if (block.attrs.task) return "task";
    return block.attrs.ordered ? "ol" : "ul";
  }
  if (block.type === "code") return "codeBlock";
  return "text";
}

function activeMarksAt(source: string, offset: number): {
  bold: boolean; italic: boolean; strike: boolean; inlineCode: boolean;
  highlight: boolean; superscript: boolean; subscript: boolean;
} {
  const marks = {
    bold: false, italic: false, strike: false, inlineCode: false,
    highlight: false, superscript: false, subscript: false,
  };
  const visit = (tokens: ReturnType<typeof lexInline>): void => {
    for (const token of tokens) {
      if (offset < token.start || offset > token.end) continue;
      if (token.type === "strong") marks.bold = true;
      if (token.type === "em") marks.italic = true;
      if (token.type === "strike") marks.strike = true;
      if (token.type === "code") marks.inlineCode = true;
      if (token.type === "highlight") marks.highlight = true;
      if (token.type === "superscript") marks.superscript = true;
      if (token.type === "subscript") marks.subscript = true;
      if (token.children) visit(token.children);
    }
  };
  visit(lexInline(source));
  return marks;
}

function wildcardToRegex(query: string): string {
  return query
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
}

function findSearchOptions(options: FindOptions, query: string): { query: string; options: SearchOptions } {
  if (options.regex) {
    return {
      query,
      options: {
        caseSensitive: options.caseSensitive,
        wholeWord: options.wholeWord,
        regex: true,
      },
    };
  }
  if (options.wildcard) {
    return {
      query: wildcardToRegex(query),
      options: {
        caseSensitive: options.caseSensitive,
        wholeWord: options.wholeWord,
        regex: true,
      },
    };
  }
  return {
    query,
    options: {
      caseSensitive: options.caseSensitive,
      wholeWord: options.wholeWord,
      regex: false,
    },
  };
}

export function createSourceFirstEditor(parameter: WysiwygParameter): EditorHandle {
  ensureSourceFirstStyles();
  const markdown = parameter.markdown;
  const punctuation = parameter.punctuation;
  const documentDir = parameter.documentPath ? pathDirectory(parameter.documentPath) : undefined;
  const stem = documentStem(parameter.documentPath);
  let latestMarkdown = parameter.initial ?? "";
  const currentCopyTo = (): string | null => {
    const profile = documentProfileFromMarkdown(latestMarkdown);
    return profile.assets.copyTo?.trim() || null;
  };
  const localImageSrc = (path: string): string =>
    resolveImagePathForInsert(normalizeLocalTarget(path), {
      documentDir,
      useRelativePath: true,
      escapeUrl: true,
    });
  const core: CoreHandle = createEditor({
    root: parameter.root,
    initialMarkdown: parameter.initial,
    documentDir,
    onImageContextMenu: () => undefined,
    host: {
      ...(parameter.pickImage ? { pickImage: parameter.pickImage } : {}),
      pickImages: async () => {
        try {
          const paths = await api.picker.native({
            mode: "open",
            title: t("Images"),
            multiple: true,
            filters: [{
              name: t("Images"),
              extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "tif", "tiff", "avif"],
            }],
          });
          if (paths && paths.length > 0) {
            const picked: Array<{ src: string; alt?: string }> = [];
            const copyTo = currentCopyTo();
            for (const path of paths) {
              const placed = await api.image.place(parameter.docId ?? null, {
                kind: "path",
                path,
              }, copyTo);
              const name = path.split(/[\\/]/).pop() ?? "";
              picked.push({
                src: placed.src,
                alt: name.replace(/^[.]+/, "").replace(/\.[^.]+$/, ""),
              });
            }
            return picked;
          }
        } catch {
          // Fall back to the single-image hook below.
        }
        if (!parameter.pickImage) return [];
        const single = await parameter.pickImage();
        return single ? [single] : [];
      },
      openLink: (href) => {
        void openUrl(href).catch(() => undefined);
      },
      resolveImageUrl: async (request) => {
        if (!request.absolutePath) return "";
        if (request.kind === "remote" || request.kind === "data") return "";
        try {
          return await api.image.dataUrl(request.absolutePath);
        } catch {
          return "";
        }
      },
      placeImage: async (source, _origin, context) => {
        try {
          const copyTo = context?.copyTo ?? currentCopyTo();
          let arg: ImageSourceArg;
          if (source.kind === "file") {
            const ext = source.file.name.split(".").pop();
            arg = {
              kind: "base64",
              data: await fileBase64(source.file),
              ...(ext ? { ext } : {}),
            };
          } else if (source.kind === "path") {
            arg = { kind: "path", path: source.path };
          } else if (source.kind === "url") {
            arg = { kind: "url", url: source.url };
          } else {
            arg = { kind: "base64", data: source.data, ...(source.ext ? { ext: source.ext } : {}) };
          }
          const placed = await api.image.place(parameter.docId ?? null, arg, copyTo);
          return { src: placed.src };
        } catch {
          return null;
        }
      },
      saveImageFile: async (file, _origin, context) => {
        try {
          const ext = file.name.split(".").pop();
          const placed = await api.image.place(parameter.docId ?? null, {
            kind: "base64",
            data: await fileBase64(file),
            ...(ext ? { ext } : {}),
          }, context?.copyTo ?? currentCopyTo());
          return {
            src: placed.src,
            alt: file.name.replace(/^[.]+/, "").replace(/\.[^.]+$/, ""),
          };
        } catch {
          return null;
        }
      },
      uploadImage: async (image) => {
        const arg = contextImageSource(image);
        if (!arg) return null;
        const uploaded = await api.image.uploadOne(parameter.docId ?? null, arg);
        return { src: uploaded.url };
      },
      copyImage: async (image) => {
        if (!image.absolutePath) return null;
        const direct = image.copyTo
          ? copyToDestination(image.copyTo, documentDir, stem, image.absolutePath)
          : null;
        let destination = direct;
        if (!destination) {
          const target = await api.picker.native({
            mode: "save",
            title: t("Copy Image To"),
            defaultPath: image.absolutePath,
          });
          destination = target?.[0] ?? null;
        }
        if (!destination) return null;
        const saved = await api.image.copyFile(image.absolutePath, destination);
        return { src: localImageSrc(saved) };
      },
      moveImage: async (image) => {
        if (!image.absolutePath) return null;
        const direct = image.copyTo
          ? copyToDestination(image.copyTo, documentDir, stem, image.absolutePath)
          : null;
        let destination = direct;
        if (!destination) {
          const target = await api.picker.native({
            mode: "save",
            title: t("Rename / Move Image To"),
            defaultPath: image.absolutePath,
          });
          destination = target?.[0] ?? null;
        }
        if (!destination) return null;
        const moved = await api.image.moveFile(image.absolutePath, destination);
        return { src: localImageSrc(moved) };
      },
      renameImage: async (image) => {
        if (!image.absolutePath) return null;
        const target = await api.picker.native({
          mode: "save",
          title: t("Rename / Move Image To"),
          defaultPath: image.absolutePath,
        });
        const destination = target?.[0];
        if (!destination) return null;
        const moved = await api.image.moveFile(image.absolutePath, destination);
        return { src: localImageSrc(moved) };
      },
      deleteImage: async () => true,
      deleteImageFile: async (image) => {
        if (!image.absolutePath) return false;
        await api.image.deleteFile(image.absolutePath);
        return true;
      },
      revealImage: async (image) => {
        if (!image.absolutePath) return false;
        await revealItemInDir(image.absolutePath);
        return true;
      },
      openImage: async (image) => {
        await openUrl(image.resolvedSrc || image.src);
        return true;
      },
      copyImageContent: async (image) => {
        try {
          const blob = await fetch(image.resolvedSrc || image.src).then((response) => response.blob());
          const ClipboardItemCtor = (window as unknown as {
            ClipboardItem?: typeof ClipboardItem;
          }).ClipboardItem;
          if (!ClipboardItemCtor || !navigator.clipboard?.write) return false;
          await navigator.clipboard.write([new ClipboardItemCtor({ [blob.type || "image/png"]: blob })]);
          return true;
        } catch {
          return false;
        }
      },
    },
    strictMode: parameter.strict,
    defaultCodeLanguage: markdown?.code_default_language ?? "",
    autoCodeLanguage: markdown?.code_auto_language ?? "on-markdown-insert",
    codeLanguagePicker: markdown?.code_language_picker ?? true,
    autoCorrect: markdown?.auto_correct ?? true,
    autoPair: parameter.autoPair,
    htmlTagAutocomplete: parameter.htmlTagAutocomplete,
    firstLineIndent: markdown?.first_line_indent ?? false,
    inlineMath: markdown?.inline_math ?? true,
    subscript: markdown?.subscript ?? true,
    superscript: markdown?.superscript ?? true,
    highlight: markdown?.highlight ?? true,
    githubAlerts: markdown?.github_alerts ?? true,
    diagrams: markdown?.diagrams ?? true,
    autolink: markdown?.autolink ?? true,
    latexDelimiters: markdown?.latex_delimiters ?? true,
    codeBlockMath: markdown?.code_block_math ?? true,
    headingStyle: markdown?.heading_style ?? "atx",
    bulletMark: markdown?.bullet_mark === "star" ? "*" : markdown?.bullet_mark === "plus" ? "+" : "-",
    orderedMark: markdown?.ordered_mark === "paren" ? ")" : ".",
    codeLineWrap: markdown?.code_wrap ?? true,
    codeIndentSize: markdown?.code_indent && markdown.code_indent > 0
      ? markdown.code_indent
      : 4,
    showLineNumbers: markdown?.code_line_numbers ?? false,
    smartQuotes: Boolean(markdown?.smart_quotes),
    smartDashes: Boolean(markdown?.smart_dashes),
    smartPunctuationMode: punctuation?.mode2 === "render"
      ? "render"
      : punctuation?.mode2 === "input" ? "input" : "off",
    smartDoubleQuoteStyle: markdown?.smart_quotes_double ?? "curly",
    smartSingleQuoteStyle: markdown?.smart_quotes_single ?? "curly",
    smartDashStyle: markdown?.dash_style ?? "en-em",
    focusMode: parameter.WritingMode.focus,
    typewriterMode: parameter.WritingMode.typewriter,
    preserveLineBreaks: markdown?.show_br ?? true,
    preserveWhitespace: markdown?.whitespace_editing !== "as-html",
    mathNumbering: markdown?.equation_numbering === "ams" ? "ams" : "none",
    mathLineBreaks: false,
    mathOutput: markdown?.math_output === "mathml" ? "mathml" : "svg",
    knuthPlass: parameter.knuthPlass,
    onChange: (value) => {
      latestMarkdown = value;
      parameter.onChange(value);
      reportCommandState();
    },
  });
  const computed = getComputedStyle(parameter.root);
  if (computed.color) parameter.root.style.setProperty("--text-color", computed.color);
  if (computed.backgroundColor && computed.backgroundColor !== "rgba(0, 0, 0, 0)") {
    parameter.root.style.setProperty("--bg-color", computed.backgroundColor);
  }
  if (computed.fontFamily) parameter.root.style.setProperty("--ne-doc-font", computed.fontFamily);
  if (parameter.readOnly) {
    parameter.root.setAttribute("contenteditable", "false");
  }

  let query = "";
  let findOptions: FindOptions | null = null;

  const selectionRange = (): EditorSelectionRange => {
    const selection = core.getSelection();
    if (!selection) return { anchor: 0, head: 0 };
    const doc = core.getDocument();
    let offset = 0;
    for (const block of doc.blocks) {
      if (block.id === selection.blockId) {
        return {
          anchor: offset + selection.anchor,
          head: offset + selection.head,
        };
      }
      offset += block.source.length + 1;
    }
    return { anchor: 0, head: 0 };
  };

  const reportSelection = (): void => {
    const domSelection = window.getSelection();
    const snapshot: SelectionSnapshot = {
      text: domSelection?.toString() ?? "",
      empty: !domSelection || domSelection.isCollapsed,
    };
    parameter.onSelection(snapshot);
    reportCommandState();
  };

  const reportFind = (): void => {
    const status: FindStatus = { query, total: 0, current: 0 };
    if (!query) {
      parameter.onFindStatus(status);
      return;
    }
    const converted = findSearchOptions(findOptions ?? {
      caseSensitive: false, wholeWord: false, regex: false, wildcard: false,
    }, query);
    const matches = findDocumentMatches(core.getDocument(), converted.query, converted.options);
    status.total = matches.length;
    const selection = core.getSelection();
    if (selection && matches.length > 0) {
      const from = Math.min(selection.anchor, selection.head);
      const to = Math.max(selection.anchor, selection.head);
      const index = matches.findIndex((match) =>
        match.blockId === selection.blockId &&
        match.start === from && match.end === to,
      );
      if (index >= 0) status.current = index + 1;
    }
    parameter.onFindStatus(status);
  };

  const reportCommandState = (): void => {
    const selection = core.getSelection();
    const doc = core.getDocument();
    const block = selection
      ? doc.blocks.find((item) => item.id === selection.blockId)
      : undefined;
    const marks = block && selection
      ? activeMarksAt(block.source, selection.anchor)
      : {
        bold: false, italic: false, strike: false, inlineCode: false,
        highlight: false, superscript: false, subscript: false,
      };
    const state: CommandState = {
      bold: marks.bold,
      italic: marks.italic,
      strike: marks.strike,
      inlineCode: marks.inlineCode,
      highlight: marks.highlight,
      superscript: marks.superscript,
      subscript: marks.subscript,
      underline: false,
      block: blockKind(block),
      overtype: false,
      inTable: block?.type === "table",
      tableCell: null,
      hasSelection: Boolean(
        selection && selection.anchor !== selection.head,
      ),
      hasHeadings: doc.blocks.some((item) => item.type === "heading"),
    };
    parameter.onCommandState(state);
  };

  const onSelectionChange = () => reportSelection();
  document.addEventListener("selectionchange", onSelectionChange);
  reportCommandState();
  parameter.onSelection({ text: window.getSelection()?.toString() ?? "", empty: true });
  parameter.onFindStatus({ query: "", total: 0, current: 0 });

  const updateFrontMatter = (payload: CommandPayload | undefined): boolean => {
    if (!payload || payload.frontMatter === undefined) return false;
    const doc = parseDocument(core.getMarkdown());
    const blocks = doc.blocks.filter((block) => block.type !== "frontMatter");
    const body = serializeDocument({ blocks });
    const frontMatter = payload.frontMatter?.trim() ?? "";
    if (!frontMatter) {
      core.setMarkdown(body);
      return true;
    }
    const source = frontMatter.startsWith("---")
      ? frontMatter
      : `---\n${frontMatter}\n---`;
    core.setMarkdown(`${source}\n${body ? `\n${body}` : ""}`);
    return true;
  };

  const selectionContent = (): SelectionContent | null => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (!parameter.root.contains(range.commonAncestorContainer)) return null;
    const container = document.createElement("div");
    container.append(range.cloneContents());
    return {
      text: selection.toString(),
      html: clipboardHtmlFromElement(container, core.getDocument()),
    };
  };

  return {
    getMarkdown: () => core.getMarkdown(),
    setMarkdown: (value: string) => core.setMarkdown(value),
    replaceAllFromHost: (value: string) => {
      core.setMarkdown(value);
      return true;
    },
    focus: () => core.focus(),
    focusAtStart: () => {
      const first = core.getDocument().blocks[0];
      if (first) core.setSelection(first.id, 0, 0);
      core.focus();
    },
    setWritingModes: (mode: WritingMode) => {
      core.updateSettings({
        focusMode: mode.focus,
        focusScope: mode.focusScope ?? "paragraph",
        typewriterMode: mode.typewriter,
      });
    },
    setVimInput: (_config: VimArgs[0]) => undefined,
    setReview: (_preview: ReviewArgs[0], _viewMode: ReviewArgs[1]) => undefined,
    runCommand: (name: EditorCommand, payload?: CommandPayload) => {
      if (name === "frontMatter") return updateFrontMatter(payload);
      if (name === "insertClipboard") {
        const result = core.runCommand("insertClipboard", {
          text: payload?.text ?? "",
          html: payload?.html ?? "",
        });
        reportSelection();
        return result;
      }
      const result = core.runCommand(name, payload);
      reportSelection();
      reportFind();
      return result;
    },
    insertAtCursorPlace: (text: string) => {
      const result = core.runCommand("insertText", { text });
      reportSelection();
      return result;
    },
    setFind: (nextQuery: string, options: FindOptions) => {
      query = nextQuery;
      findOptions = options;
      reportFind();
    },
    findStep: (direction: 1 | -1) => {
      if (!query) return;
      const converted = findSearchOptions(findOptions ?? {
        caseSensitive: false, wholeWord: false, regex: false, wildcard: false,
      }, query);
      core.runCommand(direction > 0 ? "findNext" : "findPrevious", {
        query: converted.query,
        options: converted.options,
      });
      reportFind();
    },
    clearFind: () => {
      query = "";
      findOptions = null;
      parameter.onFindStatus({ query: "", total: 0, current: 0 });
    },
    replaceCurrent: (text: string) => {
      if (!query) return false;
      const converted = findSearchOptions(findOptions ?? {
        caseSensitive: false, wholeWord: false, regex: false, wildcard: false,
      }, query);
      const matches = findDocumentMatches(core.getDocument(), converted.query, converted.options);
      const selection = core.getSelection();
      if (!selection) return false;
      const from = Math.min(selection.anchor, selection.head);
      const to = Math.max(selection.anchor, selection.head);
      const current = matches.some((match) =>
        match.blockId === selection.blockId && match.start === from && match.end === to,
      );
      if (!current) return false;
      const result = core.runCommand("replace", {
        query: converted.query,
        replacement: text,
        options: converted.options,
      });
      reportFind();
      return result;
    },
    replaceAll: (text: string) => {
      if (!query) return 0;
      const converted = findSearchOptions(findOptions ?? {
        caseSensitive: false, wholeWord: false, regex: false, wildcard: false,
      }, query);
      const count = findDocumentMatches(core.getDocument(), converted.query, converted.options).length;
      if (count === 0) return 0;
      core.runCommand("replaceAll", {
        query: converted.query,
        replacement: text,
        options: converted.options,
      });
      reportFind();
      return count;
    },
    jumpToMarkTitle: (target: { line: number; index: number }) => {
      const doc = core.getDocument();
      let line = 0;
      for (const block of doc.blocks) {
        const lines = block.source.split("\n").length;
        if (target.line >= line && target.line < line + lines) {
          core.setSelection(block.id, 0, 0);
          core.focus();
          return;
        }
        line += lines;
      }
    },
    selection: selectionContent,
    selectionRange,
    restoreSelection: (range: EditorSelectionRange) => {
      const doc = core.getDocument();
      let offset = 0;
      for (const block of doc.blocks) {
        const end = offset + block.source.length;
        if (range.anchor <= end || block === doc.blocks[doc.blocks.length - 1]) {
          const localAnchor = Math.max(0, Math.min(block.source.length, range.anchor - offset));
          const localHead = Math.max(0, Math.min(block.source.length, range.head - offset));
          core.setSelection(block.id, localAnchor, localHead);
          core.focus();
          return;
        }
        offset = end + 1;
      }
    },
    destroy: () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      core.destroy();
    },
  };
}
