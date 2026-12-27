import type { EditorView } from "@milkdown/kit/prose/view";
import type { EditorHandle } from "@nota-md/core/editor/create";

import { markdownRoundTripCases } from "./conformance-data";

export interface MountOptions {
  autoLinks?: boolean;
  autoPair?: boolean;
  defaultIndent?: number;
  keyboardExperience?: boolean;
  knuthPlass?: boolean;
  vim?: boolean;
}

export interface ConformanceApi {
  mount(markdown: string, options?: MountOptions): Promise<HTMLElement>;
  serialized(): string;
  editor(): EditorHandle;
  view(): EditorView | null;
  nextFrames(count?: number): Promise<void>;
  pasteText(text: string, html?: string): Promise<void>;
  waitFor<T extends Element>(selector: string, timeout?: number): Promise<T>;
}

export interface ConformanceTest {
  name: string;
  run: () => Promise<void>;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function findTextPosition(view: EditorView, needle: string, offset = 0): number {
  let found = -1;
  view.state.doc.descendants((node, position) => {
    if (found >= 0) return false;
    if (!node.isText) return true;
    const index = (node.text ?? "").indexOf(needle);
    if (index >= 0) found = position + index;
    return true;
  });
  if (found < 0) throw new Error(`text not found: ${JSON.stringify(needle)}`);
  return found + offset;
}

function findOptions(overrides: Partial<FindOptions> = {}): FindOptions {
  return {
    caseSensitive: false,
    wholeWord: false,
    regex: false,
    wildcard: false,
    ...overrides,
  };
}

interface FindOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
  wildcard: boolean;
}

export function createConformanceTests(api: ConformanceApi): ConformanceTest[] {
  const tests: ConformanceTest[] = [];

  async function select(
    markdown: string,
    needle: string,
    fromOffset = 0,
    toOffset = fromOffset,
  ): Promise<void> {
    await api.mount(markdown);
    const view = api.view();
    assert(view, "the editor view is unavailable");
    const from = findTextPosition(view, needle, fromOffset);
    const to = findTextPosition(view, needle, toOffset);
    api.editor().restoreSelection({ anchor: from, head: to });
    await api.nextFrames();
  }

  async function paste(markdown: string, text: string, html = ""): Promise<string> {
    await api.mount(markdown);
    await api.pasteText(text, html);
    return api.serialized();
  }

  for (const item of markdownRoundTripCases) {
    tests.push({
      name: `markdown round-trip: ${item.name}`,
      async run() {
        await api.mount(item.markdown);
        assertEqual(api.serialized(), item.expected, `round-trip ${item.name}`);
      },
    });
  }

  const domCases: Array<{ name: string; run: () => Promise<void> }> = [
    {
      name: "headings render all six levels",
      async run() {
        const prose = await api.mount(
          "# h1\n\n## h2\n\n### h3\n\n#### h4\n\n##### h5\n\n###### h6",
        );
        for (let level = 1; level <= 6; level++) {
          assert(prose.querySelector(`h${level}`), `heading level ${level} missing`);
        }
      },
    },
    {
      name: "aligned table cells carry matching alignment",
      async run() {
        const prose = await api.mount(
          "| a | b | c |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |",
        );
        const cells = [...prose.querySelectorAll<HTMLElement>("th")];
        assertEqual(cells.length, 3, "header cell count");
        assertEqual(cells[0]!.style.textAlign, "left", "left alignment");
        assertEqual(cells[1]!.style.textAlign, "center", "center alignment");
        assertEqual(cells[2]!.style.textAlign, "right", "right alignment");
      },
    },
    {
      name: "escaped table pipe stays inside one cell without a backslash",
      async run() {
        const prose = await api.mount("| a | b |\n| --- | --- |\n| x | y \\| z |");
        const cells = [...prose.querySelectorAll("td")];
        assertEqual(cells.length, 2, "table data cell count");
        const escape = cells[1]!.querySelector<HTMLElement>(".nota-escape-char");
        assertEqual(escape?.dataset.symbol, "|", "escaped pipe symbol");
        assertEqual(
          cells[1]!.textContent?.replaceAll("\\", ""),
          "y | z",
          "escaped pipe cell visible text",
        );
      },
    },
    {
      name: "task list items expose checked state",
      async run() {
        const prose = await api.mount("- [ ] todo\n- [x] done\n- [X] done upper");
        const items = [...prose.querySelectorAll<HTMLElement>("li")];
        assertEqual(items.length, 3, "task item count");
        assert(
          items.every((item) => item.dataset.itemType === "task"),
          "task items lost data-item-type",
        );
        assertEqual(
          items.map((item) => item.dataset.checked).join(","),
          "false,true,true",
          "task checked states",
        );
      },
    },
    {
      name: "code fences keep language and info string metadata",
      async run() {
        const prose = await api.mount('```js title="app.js" {example}\nconst a = 1;\n```');
        const pre = prose.querySelector<HTMLElement>("pre");
        assert(pre, "code fence preview missing");
        assertEqual(pre.dataset.language, "js", "code fence language");
        assertEqual(pre.dataset.meta, 'title="app.js" {example}', "code fence info string");
      },
    },
    {
      name: "inline and block math use their matching editor nodes",
      async run() {
        const inline = await api.mount("Inline $E = mc^2$ math");
        assert(inline.querySelector(".nota-math-inline"), "inline math node missing");
        const block = await api.mount("$$\na^2 + b^2 = c^2\n$$");
        assert(block.querySelector(".nota-math-block"), "block math node missing");
      },
    },
    {
      name: "all GitHub alert types keep their kind",
      async run() {
        for (const [kind, label] of [
          ["note", "NOTE"],
          ["tip", "TIP"],
          ["important", "IMPORTANT"],
          ["warning", "WARNING"],
          ["caution", "CAUTION"],
        ] as const) {
          const prose = await api.mount(`> [!${label}]\n> body text`);
          const quote = prose.querySelector<HTMLElement>("blockquote");
          assert(quote, `${kind} alert blockquote missing`);
          assertEqual(quote.dataset.githubAlert, kind, `${kind} alert type`);
        }
      },
    },
    {
      name: "footnotes render references and definitions",
      async run() {
        const prose = await api.mount("Text with a note[^1].\n\n[^1]: Note body");
        const reference = prose.querySelector<HTMLElement>("sup[data-type='footnote_reference']");
        const definition = prose.querySelector<HTMLElement>("dl[data-type='footnote_definition']");
        assert(reference && definition, "footnote nodes missing");
        assertEqual(reference.dataset.label, "1", "footnote reference label");
        assertEqual(definition.dataset.label, "1", "footnote definition label");
        assert(definition.textContent?.includes("Note body"), "footnote definition body missing");
      },
    },
    {
      name: "front matter stays out of the body and survives serialization",
      async run() {
        const source = "---\ntitle: Nota\ntags: [a, b]\n---\n\n# Body";
        const prose = await api.mount(source);
        assert(!prose.textContent?.includes("title: Nota"), "front matter leaked into the body");
        assert(prose.querySelector("h1"), "body heading missing after front matter");
        assertEqual(api.serialized(), source, "front matter round-trip");
      },
    },
    {
      name: "reference links and images resolve into inline elements",
      async run() {
        const prose = await api.mount(
          "[label][ref]\n\n![alt][img]\n\n[ref]: https://example.com \"Title\"\n[img]: https://example.com/a.png",
        );
        const link = prose.querySelector<HTMLAnchorElement>("a[href='https://example.com']");
        const image = prose.querySelector<HTMLImageElement>(".nota-image img");
        assert(link, "reference link did not resolve");
        assertEqual(link.title, "Title", "reference link title");
        assert(image, "reference image did not resolve");
        assertEqual(image.getAttribute("alt"), "alt", "reference image alt");
      },
    },
    {
      name: "soft and hard line breaks keep distinct break markers",
      async run() {
        const soft = await api.mount("first line\nsecond line");
        const softBreak = soft.querySelector<HTMLElement>("br[data-type='hardbreak']");
        assertEqual(softBreak?.dataset.isInline, "true", "soft break marker");
        const hard = await api.mount("first line\\\nsecond line");
        const hardBreak = hard.querySelector<HTMLElement>("br[data-type='hardbreak']");
        assertEqual(hardBreak?.dataset.isInline, "false", "hard break marker");
      },
    },
    {
      name: "inline and block HTML keep source and rendered representations",
      async run() {
        const inline = await api.mount("Text with <span class=\"x\">inline</span> here");
        assert(inline.querySelector("[data-type='html']"), "inline HTML marker missing");
        const block = await api.mount("<div class=\"note\">\n  <p>Hello</p>\n</div>");
        assert(block.querySelector(".nota-html-block"), "block HTML node missing");
      },
    },
    {
      name: "nested lists and quotes keep their container structure",
      async run() {
        const prose = await api.mount("> - outer\n>   - inner");
        assert(prose.querySelector("blockquote ul"), "list inside quote missing");
        assert(prose.querySelector("blockquote ul ul"), "nested list inside quote missing");
      },
    },
    {
      name: "formatted link labels stay one continuous link mark",
      async run() {
        await api.mount("[**bold** label](https://example.com)");
        const view = api.view();
        assert(view, "the editor view is unavailable");
        const hrefs = new Set<string>();
        const textParts: string[] = [];
        view.state.doc.descendants((node) => {
          const link = node.marks.find((mark) => mark.type.name === "link");
          if (link) {
            hrefs.add(String(link.attrs.href));
            if (node.isText) textParts.push(node.text ?? "");
          }
          return true;
        });
        assertEqual([...hrefs].join(","), "https://example.com", "link hrefs");
        assertEqual(textParts.join(""), "bold label", "link label text");
      },
    },
    {
      name: "double-backtick code spans keep their inner backtick",
      async run() {
        const prose = await api.mount("Use ``code with ` tick`` here");
        const code = [...prose.querySelectorAll("code")].map((item) => item.textContent).join("");
        assertEqual(code, "code with ` tick", "code span content");
      },
    },
  ];

  for (const item of domCases) {
    tests.push({ name: `markdown semantics: ${item.name}`, run: item.run });
  }

  const commandCases: Array<{ name: string; run: () => Promise<void> }> = [
    {
      name: "bold toggles on and off for a selection",
      async run() {
        await select("word", "word", 0, 4);
        assert(api.editor().runCommand("bold"), "bold command rejected");
        assertEqual(api.serialized(), "**word**", "bold on");
        assert(api.editor().runCommand("bold"), "bold command rejected while active");
        assertEqual(api.serialized(), "word", "bold off");
      },
    },
    {
      name: "italic formats a selection",
      async run() {
        await select("word", "word", 0, 4);
        api.editor().runCommand("italic");
        assertEqual(api.serialized(), "*word*", "italic");
      },
    },
    {
      name: "inline code formats a selection",
      async run() {
        await select("word", "word", 0, 4);
        api.editor().runCommand("inlineCode");
        assertEqual(api.serialized(), "`word`", "inline code");
      },
    },
    {
      name: "strikethrough formats a selection",
      async run() {
        await select("word", "word", 0, 4);
        api.editor().runCommand("strike");
        assertEqual(api.serialized(), "~~word~~", "strikethrough");
      },
    },
    {
      name: "highlight formats a selection",
      async run() {
        await select("word", "word", 0, 4);
        api.editor().runCommand("highlight");
        assertEqual(api.serialized(), "==word==", "highlight");
      },
    },
    {
      name: "superscript and subscript format selections",
      async run() {
        await select("x2", "2", 0, 1);
        api.editor().runCommand("superscript");
        assertEqual(api.serialized(), "x^2^", "superscript");
        await select("H2O", "2", 0, 1);
        api.editor().runCommand("subscript");
        assertEqual(api.serialized(), "H~2~O", "subscript");
      },
    },
    {
      name: "underline and keyboard tags serialize as HTML marks",
      async run() {
        await select("word", "word", 0, 4);
        api.editor().runCommand("underline");
        assertEqual(api.serialized(), "<u>word</u>", "underline");
        await select("word", "word", 0, 4);
        api.editor().runCommand("kbd");
        assertEqual(api.serialized(), "<kbd>word</kbd>", "keyboard tag");
      },
    },
    {
      name: "heading commands set and clear heading levels",
      async run() {
        await api.mount("Title");
        api.editor().runCommand("h2");
        assertEqual(api.serialized(), "## Title", "paragraph to h2");
        api.editor().runCommand("h3");
        assertEqual(api.serialized(), "### Title", "h2 to h3");
        api.editor().runCommand("h3");
        assertEqual(api.serialized(), "Title", "h3 to paragraph");
        api.editor().runCommand("h1");
        assertEqual(api.serialized(), "# Title", "paragraph to h1");
      },
    },
    {
      name: "quote command wraps and unwraps a paragraph",
      async run() {
        await api.mount("Quote");
        api.editor().runCommand("quote");
        assertEqual(api.serialized(), "> Quote", "paragraph to quote");
        api.editor().runCommand("quote");
        assertEqual(api.serialized(), "Quote", "quote to paragraph");
      },
    },
    {
      name: "bullet list command wraps and unwraps a paragraph",
      async run() {
        await api.mount("Item");
        api.editor().runCommand("ul");
        assertEqual(api.serialized(), "- Item", "paragraph to bullet list");
        api.editor().runCommand("ul");
        assertEqual(api.serialized(), "Item", "bullet list to paragraph");
      },
    },
    {
      name: "ordered list command wraps a paragraph",
      async run() {
        await api.mount("Item");
        api.editor().runCommand("ol");
        assertEqual(api.serialized(), "1. Item", "paragraph to ordered list");
      },
    },
    {
      name: "task list command converts a bullet list",
      async run() {
        await api.mount("- Item");
        api.editor().runCommand("task");
        assertEqual(api.serialized(), "- [ ] Item", "bullet list to task list");
      },
    },
    {
      name: "code block command converts and restores a paragraph",
      async run() {
        await api.mount("Code");
        api.editor().runCommand("codeBlock");
        assertEqual(api.serialized(), "```\nCode\n```", "paragraph to code block");
        api.editor().runCommand("codeBlock");
        assertEqual(api.serialized(), "Code", "code block to paragraph");
      },
    },
    {
      name: "horizontal rule command turns an empty paragraph into a rule",
      async run() {
        await api.mount("");
        api.editor().runCommand("hr");
        assert(api.serialized().includes("---"), `horizontal rule missing: ${api.serialized()}`);
      },
    },
    {
      name: "math block command inserts a math block node",
      async run() {
        await api.mount("");
        api.editor().runCommand("mathBlock");
        assert(api.view()?.dom.querySelector(".nota-math-block"), "math block node missing");
      },
    },
    {
      name: "table row and column commands resize the current table",
      async run() {
        await api.mount("| a | b |\n| --- | --- |\n| 1 | 2 |");
        const view = api.view();
        assert(view, "the editor view is unavailable");
        const position = findTextPosition(view, "1");
        api.editor().restoreSelection({ anchor: position, head: position });
        await api.nextFrames();
        api.editor().runCommand("tableRowBelow");
        assertEqual(view.dom.querySelectorAll("tr").length, 3, "row below");
        api.editor().runCommand("tableColRight");
        assertEqual(
          view.dom.querySelectorAll("tr")[0]!.querySelectorAll("th,td").length,
          3,
          "column right",
        );
      },
    },
    {
      name: "link commands apply and remove a link over selected text",
      async run() {
        await select("label", "label", 0, 5);
        api.editor().runCommand("linkSet", { href: "https://example.com" });
        assertEqual(api.serialized(), "[label](https://example.com)", "link applied");
        api.editor().runCommand("linkRemove");
        assertEqual(api.serialized(), "label", "link removed");
      },
    },
    {
      name: "image command inserts an image node with alt text",
      async run() {
        await api.mount("Image");
        api.editor().runCommand("image", {
          src: "https://example.com/a.png",
          alt: "Alt",
        });
        assert(api.view()?.dom.querySelector(".nota-image img"), "image node missing");
        assert(
          api.serialized().includes("![Alt](https://example.com/a.png)"),
          `image markdown missing: ${api.serialized()}`,
        );
      },
    },
    {
      name: "footnote command inserts a reference and a definition",
      async run() {
        await api.mount("Text");
        api.editor().runCommand("footnote");
        const output = api.serialized();
        assert(output.includes("[^1]"), `footnote reference missing: ${output}`);
        assert(output.includes("[^1]:"), `footnote definition missing: ${output}`);
      },
    },
    {
      name: "alert command wraps a paragraph into a GitHub alert",
      async run() {
        await api.mount("Note body");
        api.editor().runCommand("alertNote");
        const output = api.serialized();
        assert(output.includes("> [!NOTE]"), `alert marker missing: ${output}`);
        assert(output.includes("Note body"), `alert body missing: ${output}`);
      },
    },
    {
      name: "cross-block selection bolds every selected paragraph",
      async run() {
        await api.mount("one\n\ntwo");
        const view = api.view();
        assert(view, "the editor view is unavailable");
        const end = findTextPosition(view, "two", 3);
        api.editor().restoreSelection({ anchor: 1, head: end });
        await api.nextFrames();
        api.editor().runCommand("bold");
        assertEqual(api.serialized(), "**one**\n\n**two**", "cross-block bold");
      },
    },
  ];

  for (const item of commandCases) {
    tests.push({ name: `editor command: ${item.name}`, run: item.run });
  }

  const pasteCases: Array<{ name: string; run: () => Promise<void> }> = [
    {
      name: "plain text keeps a single soft newline",
      async run() {
        assertEqual(await paste("", "hello\nworld"), "hello\nworld", "plain newline paste");
      },
    },
    {
      name: "Markdown source pastes as rendered blocks",
      async run() {
        assertEqual(
          await paste("", "# Title\n\n- one\n- two\n\n**bold**"),
          "# Title\n\n- one\n- two\n\n**bold**",
          "Markdown source paste",
        );
      },
    },
    {
      name: "Markdown escapes survive a Markdown paste",
      async run() {
        assertEqual(
          await paste("", "\\*not italic\\*\n\n`inline`"),
          "\\*not italic\\*\n\n`inline`",
          "escaped Markdown paste",
        );
      },
    },
    {
      name: "a bare URL pastes as an autolink",
      async run() {
        assertEqual(await paste("", "https://example.com"), "<https://example.com>", "URL paste");
      },
    },
    {
      name: "HTML bold and emphasis convert to Markdown marks",
      async run() {
        assertEqual(
          await paste("", "bold", "<p><strong>bold</strong></p>"),
          "**bold**",
          "HTML bold paste",
        );
        assertEqual(
          await paste("", "code", "<p><em>italic</em> and <code>code</code></p>"),
          "*italic* and `code`",
          "HTML emphasis and code paste",
        );
      },
    },
    {
      name: "HTML lists convert to Markdown list syntax",
      async run() {
        assertEqual(
          await paste("", "one\ntwo", "<ul><li>one</li><li>two</li></ul>"),
          "- one\n- two",
          "unordered list paste",
        );
        assertEqual(
          await paste("", "one\ntwo", "<ol><li>one</li><li>two</li></ol>"),
          "1. one\n2. two",
          "ordered list paste",
        );
      },
    },
    {
      name: "HTML task lists preserve checkbox state",
      async run() {
        assertEqual(
          await paste(
            "",
            "one\ntwo",
            '<ul><li><input type="checkbox"> one</li><li><input type="checkbox" checked> two</li></ul>',
          ),
          "- [ ] one\n- [x] two",
          "task list paste",
        );
      },
    },
    {
      name: "HTML tables convert to GFM tables",
      async run() {
        assertEqual(
          await paste(
            "",
            "a\tb\n1\t2",
            "<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>",
          ),
          "| a  | b  |\n| :- | :- |\n| 1  | 2  |",
          "HTML table paste",
        );
      },
    },
    {
      name: "HTML links keep their href and formatting",
      async run() {
        assertEqual(
          await paste("", "label", '<a href="https://example.com">label</a>'),
          "[label](https://example.com)",
          "HTML link paste",
        );
        assertEqual(
          await paste("", "bold", '<p><strong><a href="https://example.com">bold</a></strong></p>'),
          "[**bold**](https://example.com)",
          "HTML formatted link paste",
        );
      },
    },
    {
      name: "HTML scripts are removed and surrounding text survives",
      async run() {
        assertEqual(
          await paste("", "alert(1)", "<p>safe<script>alert(1)</script></p>"),
          "safe",
          "HTML script paste",
        );
      },
    },
    {
      name: "HTML blockquotes and headings convert to Markdown blocks",
      async run() {
        assertEqual(
          await paste("", "quote", "<blockquote><p>quote</p></blockquote>"),
          "> quote",
          "HTML quote paste",
        );
        assertEqual(await paste("", "Title", "<h2>Title</h2>"), "## Title", "HTML heading paste");
      },
    },
    {
      name: "TSV and CSV clipboard tables become Markdown tables",
      async run() {
        assertEqual(
          await paste("", "a\tb\n1\t2"),
          "| a | b |\n| - | - |\n| 1 | 2 |",
          "TSV table paste",
        );
        assertEqual(
          await paste("", "a,b\n1,2"),
          "| a | b |\n| - | - |\n| 1 | 2 |",
          "CSV table paste",
        );
      },
    },
    {
      name: "nested HTML lists keep their hierarchy",
      async run() {
        assertEqual(
          await paste("", "a\nb", "<ul><li>a<ul><li>b</li></ul></li></ul>"),
          "- a\n  - b",
          "nested HTML list paste",
        );
      },
    },
  ];

  for (const item of pasteCases) {
    tests.push({ name: `clipboard paste: ${item.name}`, run: item.run });
  }

  const findCases: Array<{ name: string; run: () => Promise<void> }> = [
    {
      name: "literal braces are not treated as regex quantifiers",
      async run() {
        await api.mount("aa a{2}");
        api.editor().setFind("a{2}", findOptions());
        assertEqual(api.editor().replaceAll("X"), 1, "literal brace match count");
        assertEqual(api.serialized(), "aa X", "literal brace replacement");
      },
    },
    {
      name: "case sensitivity changes the match set",
      async run() {
        await api.mount("Foo foo FOO");
        api.editor().setFind("foo", findOptions());
        assertEqual(api.editor().replaceAll("X"), 3, "case-insensitive count");
        assertEqual(api.serialized(), "X X X", "case-insensitive replacement");
        await api.mount("Foo foo FOO");
        api.editor().setFind("foo", findOptions({ caseSensitive: true }));
        assertEqual(api.editor().replaceAll("X"), 1, "case-sensitive count");
        assertEqual(api.serialized(), "Foo X FOO", "case-sensitive replacement");
      },
    },
    {
      name: "whole-word matching skips substrings",
      async run() {
        await api.mount("cat category scatter");
        api.editor().setFind("cat", findOptions({ wholeWord: true }));
        assertEqual(api.editor().replaceAll("X"), 1, "whole-word count");
        assertEqual(api.serialized(), "X category scatter", "whole-word replacement");
      },
    },
    {
      name: "regex mode matches digit runs",
      async run() {
        await api.mount("a1 b22 c333");
        api.editor().setFind("\\d+", findOptions({ regex: true }));
        assertEqual(api.editor().replaceAll("#"), 3, "regex count");
        assertEqual(api.serialized(), "a# b# c#", "regex replacement");
      },
    },
    {
      name: "invalid regex is a safe no-op",
      async run() {
        await api.mount("abc");
        api.editor().setFind("[", findOptions({ regex: true }));
        assertEqual(api.editor().replaceAll("X"), 0, "invalid regex replacement count");
        assertEqual(api.serialized(), "abc", "invalid regex document");
      },
    },
    {
      name: "replace current updates one match and can be undone",
      async run() {
        await api.mount("foo foo");
        api.editor().setFind("foo", findOptions());
        assert(api.editor().replaceCurrent("bar"), "replaceCurrent returned false");
        assertEqual(api.serialized(), "bar foo", "replace current");
        api.editor().runCommand("undo");
        assertEqual(api.serialized(), "foo foo", "replace current undo");
      },
    },
    {
      name: "replace all is one undoable transaction",
      async run() {
        await api.mount("foo foo foo");
        api.editor().setFind("foo", findOptions());
        assertEqual(api.editor().replaceAll("bar"), 3, "replace all count");
        assertEqual(api.serialized(), "bar bar bar", "replace all");
        api.editor().runCommand("undo");
        assertEqual(api.serialized(), "foo foo foo", "replace all undo");
      },
    },
  ];

  for (const item of findCases) {
    tests.push({ name: `find and replace: ${item.name}`, run: item.run });
  }

  const historyCases: Array<{ name: string; run: () => Promise<void> }> = [
    {
      name: "undo and redo restore a bold command",
      async run() {
        await select("word", "word", 0, 4);
        api.editor().runCommand("bold");
        assertEqual(api.serialized(), "**word**", "bold applied");
        api.editor().runCommand("undo");
        assertEqual(api.serialized(), "word", "bold undone");
        api.editor().runCommand("redo");
        assertEqual(api.serialized(), "**word**", "bold redone");
      },
    },
    {
      name: "whole-document replacement is undone in one step",
      async run() {
        await api.mount("old");
        api.editor().replaceAllFromHost("new");
        assertEqual(api.serialized(), "new", "replacement applied");
        api.editor().runCommand("undo");
        assertEqual(api.serialized(), "old", "replacement undone");
        api.editor().runCommand("redo");
        assertEqual(api.serialized(), "new", "replacement redone");
      },
    },
  ];

  for (const item of historyCases) {
    tests.push({ name: `history: ${item.name}`, run: item.run });
  }

  return tests;
}
