// Round-trip expectations for real-editor Markdown conformance.
// Each source is mounted in Nota Core and must serialize to `expected`.

export interface MarkdownRoundTripCase {
  name: string;
  markdown: string;
  expected: string;
}

export const markdownRoundTripCases: readonly MarkdownRoundTripCase[] = [
  {
    name: "atx headings",
    markdown: "# h1\n\n## h2\n\n### h3\n\n#### h4\n\n##### h5\n\n###### h6",
    expected: "# h1\n\n## h2\n\n### h3\n\n#### h4\n\n##### h5\n\n###### h6",
  },
  {
    name: "atx closing",
    markdown: "## heading ##",
    expected: "## heading",
  },
  {
    name: "atx tab",
    markdown: "#\theading",
    expected: "# heading",
  },
  {
    name: "atx missing space",
    markdown: "#5 bolt",
    expected: "#5 bolt",
  },
  {
    name: "setext h1",
    markdown: "Hello world\n===========",
    expected: "Hello world\n===========",
  },
  {
    name: "setext h2",
    markdown: "Hello world\n-----------",
    expected: "Hello world\n-----------",
  },
  {
    name: "thematic break",
    markdown: "before\n\n---\n\nafter",
    expected: "before\n\n---\n\nafter",
  },
  {
    name: "thematic stars",
    markdown: "before\n\n***\n\nafter",
    expected: "before\n\n---\n\nafter",
  },
  {
    name: "thematic underscores",
    markdown: "before\n\n___\n\nafter",
    expected: "before\n\n---\n\nafter",
  },
  {
    name: "fence js",
    markdown: "```js\nconst x = 1;\nconst y = 2;\n```",
    expected: "```js\nconst x = 1;\nconst y = 2;\n```",
  },
  {
    name: "fence plain",
    markdown: "```\nplain code\ntwo lines\n```",
    expected: "```\nplain code\ntwo lines\n```",
  },
  {
    name: "fence blank",
    markdown: "```js\nline 1\n\nline 3\n```",
    expected: "```js\nline 1\n\nline 3\n```",
  },
  {
    name: "fence tilde",
    markdown: "~~~js\nconst x = 1;\n~~~",
    expected: "```js\nconst x = 1;\n```",
  },
  {
    name: "fence tilde plain",
    markdown: "~~~\nplain code\n~~~",
    expected: "```\nplain code\n```",
  },
  {
    name: "fence long wrap",
    markdown: "````\n```\ninside\n```\n````",
    expected: "````\n```\ninside\n```\n````",
  },
  {
    name: "fence info attrs",
    markdown: "```js title=\"app.js\" {example}\nconst a = 1;\n```",
    expected: "```js title=\"app.js\" {example}\nconst a = 1;\n```",
  },
  {
    name: "fence info language attrs",
    markdown: "``` js title=\"app.js\"\nconst a = 1;\n```",
    expected: "```js title=\"app.js\"\nconst a = 1;\n```",
  },
  {
    name: "indented code",
    markdown: "    const x = 1;\n    const y = 2;",
    expected: "```\nconst x = 1;\nconst y = 2;\n```",
  },
  {
    name: "quote single",
    markdown: "> quoted",
    expected: "> quoted",
  },
  {
    name: "quote multi",
    markdown: "> first line\n> second line\n> third line",
    expected: "> first line\n> second line\n> third line",
  },
  {
    name: "quote nested",
    markdown: "> outer\n>\n> > inner quoted",
    expected: "> outer\n>\n> > inner quoted",
  },
  {
    name: "quote list",
    markdown: "> - one\n> - two",
    expected: "> - one\n> - two",
  },
  {
    name: "list bullets",
    markdown: "- one\n- two\n- three",
    expected: "- one\n- two\n- three",
  },
  {
    name: "list stars",
    markdown: "* one\n* two",
    expected: "* one\n* two",
  },
  {
    name: "list plus",
    markdown: "+ one\n+ two",
    expected: "+ one\n+ two",
  },
  {
    name: "list ordered",
    markdown: "1. one\n2. two\n3. three",
    expected: "1. one\n2. two\n3. three",
  },
  {
    name: "list ordered paren",
    markdown: "1) one\n2) two",
    expected: "1) one\n2) two",
  },
  {
    name: "list ordered start",
    markdown: "3. three\n4. four",
    expected: "3. three\n4. four",
  },
  {
    name: "list ordered repeated",
    markdown: "1. one\n1. two\n1. three",
    expected: "1. one\n2. two\n3. three",
  },
  {
    name: "list nested bullet",
    markdown: "- outer\n  - inner\n  - inner two\n- outer two",
    expected: "- outer\n  - inner\n  - inner two\n- outer two",
  },
  {
    name: "list nested ordered in bullet",
    markdown: "- outer\n  1. inner\n  2. inner two",
    expected: "- outer\n  1. inner\n  2. inner two",
  },
  {
    name: "list nested bullet in ordered",
    markdown: "1. outer\n   - inner\n   - inner two",
    expected: "1. outer\n   - inner\n   - inner two",
  },
  {
    name: "list bullet in ordered",
    markdown: "1. one\n2. two\n   - nested",
    expected: "1. one\n2. two\n   - nested",
  },
  {
    name: "list loose",
    markdown: "- one\n\n- two\n\n- three",
    expected: "- one\n\n- two\n\n- three",
  },
  {
    name: "list tight",
    markdown: "- one\n- two\n- three",
    expected: "- one\n- two\n- three",
  },
  {
    name: "list task",
    markdown: "- [ ] todo\n- [x] done\n- [X] done upper",
    expected: "- [ ] todo\n- [x] done\n- [x] done upper",
  },
  {
    name: "list ordered task",
    markdown: "1. [ ] todo\n2. [x] done",
    expected: "1. [ ] todo\n2. [x] done",
  },
  {
    name: "list empty items",
    markdown: "-\n-\n-",
    expected: "-\n-\n-",
  },
  {
    name: "list code block",
    markdown: "- item\n\n  ```js\n  const x = 1;\n  ```",
    expected: "- item\n\n  ```js\n  const x = 1;\n  ```",
  },
  {
    name: "list quote",
    markdown: "- item\n\n  > quote",
    expected: "- item\n\n  > quote",
  },
  {
    name: "list paragraph continuation",
    markdown: "- item\n  continued",
    expected: "- item\n  continued",
  },
  {
    name: "table simple",
    markdown: "| a | b |\n| --- | --- |\n| 1 | 2 |",
    expected: "| a | b |\n| - | - |\n| 1 | 2 |",
  },
  {
    name: "table align",
    markdown: "| a | b | c |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |",
    expected: "| a  |  b  |  c |\n| :- | :-: | -: |\n| 1  |  2  |  3 |",
  },
  {
    name: "table escaped pipe",
    markdown: "| a | b \\|piped |\n| --- | --- |\n| 1 | 2 |",
    expected: "| a | b \\|piped |\n| - | --------- |\n| 1 | 2         |",
  },
  {
    name: "table empty cells",
    markdown: "| a | b |\n| --- | --- |\n| 1 |  |",
    expected: "| a | b |\n| - | - |\n| 1 |   |",
  },
  {
    name: "table short row",
    markdown: "| a | b | c |\n| --- | --- | --- |\n| 1 |",
    expected: "| a | b | c |\n| - | - | - |\n| 1 |   |   |",
  },
  {
    name: "table long row",
    markdown: "| a | b |\n| --- | --- |\n| 1 | 2 | 3 |",
    expected: "| a | b |\n| - | - |\n| 1 | 2 |",
  },
  {
    name: "table inline",
    markdown: "| a | b |\n| --- | --- |\n| **bold** | `code` |",
    expected: "| a        | b      |\n| -------- | ------ |\n| **bold** | `code` |",
  },
  {
    name: "math block",
    markdown: "$$\na^2 + b^2 = c^2\n$$",
    expected: "$$\na^2 + b^2 = c^2\n$$",
  },
  {
    name: "footnote",
    markdown: "Text with a note[^1].\n\n[^1]: Note body",
    expected: "Text with a note[^1].\n\n[^1]: Note body",
  },
  {
    name: "footnote named",
    markdown: "Text[^note].\n\n[^note]: Named body",
    expected: "Text[^note].\n\n[^note]: Named body",
  },
  {
    name: "front matter yaml",
    markdown: "---\ntitle: Nota\ntags: [a, b]\n---\n\n# Body",
    expected: "---\ntitle: Nota\ntags: [a, b]\n---\n\n# Body",
  },
  {
    name: "front matter toml",
    markdown: "+++\ntitle = \"Nota\"\n+++\n\n# Body",
    expected: "+++\ntitle = \"Nota\"\n+++\n\n# Body",
  },
  {
    name: "alert note",
    markdown: "> [!NOTE]\n> Useful note",
    expected: "> [!NOTE]\n> Useful note",
  },
  {
    name: "alert tip",
    markdown: "> [!TIP]\n> Helpful tip",
    expected: "> [!TIP]\n> Helpful tip",
  },
  {
    name: "alert important",
    markdown: "> [!IMPORTANT]\n> Important text",
    expected: "> [!IMPORTANT]\n> Important text",
  },
  {
    name: "alert warning",
    markdown: "> [!WARNING]\n> Warning text",
    expected: "> [!WARNING]\n> Warning text",
  },
  {
    name: "alert caution",
    markdown: "> [!CAUTION]\n> Caution text",
    expected: "> [!CAUTION]\n> Caution text",
  },
  {
    name: "html block",
    markdown: "<div class=\"note\">\n  <p>Hello</p>\n</div>",
    expected: "<div class=\"note\">\n  <p>Hello</p>\n</div>",
  },
  {
    name: "html comment",
    markdown: "<!-- hidden comment -->\n\nParagraph",
    expected: "<!-- hidden comment -->\n\nParagraph",
  },
  {
    name: "hard break backslash",
    markdown: "first line\\\nsecond line",
    expected: "first line\\\nsecond line",
  },
  {
    name: "hard break spaces",
    markdown: "first line  \nsecond line",
    expected: "first line\\\nsecond line",
  },
  {
    name: "soft break",
    markdown: "first line\nsecond line",
    expected: "first line\nsecond line",
  },
  {
    name: "reference link",
    markdown: "[label][ref]\n\n[ref]: https://example.com \"Title\"",
    expected: "[label](https://example.com \"Title\")",
  },
  {
    name: "reference collapsed",
    markdown: "[label][]\n\n[label]: https://example.com",
    expected: "[label](https://example.com)",
  },
  {
    name: "reference shortcut",
    markdown: "[label]\n\n[label]: https://example.com",
    expected: "[label](https://example.com)",
  },
  {
    name: "reference image",
    markdown: "![alt][img]\n\n[img]: https://example.com/a.png \"Title\"",
    expected: "![alt](https://example.com/a.png \"Title\")",
  },
  {
    name: "reference unresolved",
    markdown: "[label][missing]",
    expected: "[label][missing]",
  },
  {
    name: "emphasis star",
    markdown: "*italic* and **bold** and ***both***",
    expected: "*italic* and **bold** and ***both***",
  },
  {
    name: "emphasis underscore",
    markdown: "_italic_ and __bold__ and ___both___",
    expected: "_italic_ and __bold__ and ___both___",
  },
  {
    name: "emphasis intraword",
    markdown: "foo_bar_baz and foo*bar*baz",
    expected: "foo_bar_baz and foo*bar*baz",
  },
  {
    name: "emphasis nested",
    markdown: "**bold *italic* bold** and *italic **bold** italic*",
    expected: "**bold *italic* bold** and *italic **bold** italic*",
  },
  {
    name: "emphasis cjk",
    markdown: "中文**粗体**中文 and 中文*斜体*中文",
    expected: "中文**粗体**中文 and 中文*斜体*中文",
  },
  {
    name: "emphasis punct",
    markdown: "a**\"quoted\"**b and a __(x)__ b",
    expected: "a**\"quoted\"**b and a __(x)__ b",
  },
  {
    name: "emphasis unmatched",
    markdown: "*unclosed and **other",
    expected: "*unclosed and **other",
  },
  {
    name: "strike",
    markdown: "~~deleted~~ text",
    expected: "~~deleted~~ text",
  },
  {
    name: "inline code",
    markdown: "Use `code` here",
    expected: "Use `code` here",
  },
  {
    name: "inline code double",
    markdown: "Use ``code with ` tick`` here",
    expected: "Use ``code with ` tick`` here",
  },
  {
    name: "inline code spaces",
    markdown: "Use `` code `` here",
    expected: "Use `code` here",
  },
  {
    name: "inline code padding",
    markdown: "` a ` and `  b  `",
    expected: "`a` and `  b  `",
  },
  {
    name: "link inline",
    markdown: "[label](https://example.com)",
    expected: "[label](https://example.com)",
  },
  {
    name: "link title",
    markdown: "[label](https://example.com \"Title\")",
    expected: "[label](https://example.com \"Title\")",
  },
  {
    name: "link angle",
    markdown: "[label](<https://example.com/a b>)",
    expected: "[label](<https://example.com/a b>)",
  },
  {
    name: "link parens",
    markdown: "[label](https://example.com/a\\(b\\))",
    expected: "[label](https://example.com/a\\(b\\))",
  },
  {
    name: "link empty dest",
    markdown: "[label]()",
    expected: "[label]()",
  },
  {
    name: "link emphasis label",
    markdown: "[**bold** label](https://example.com)",
    expected: "[**bold** label](https://example.com)",
  },
  {
    name: "link code label",
    markdown: "[`code` label](https://example.com)",
    expected: "[`code` label](https://example.com)",
  },
  {
    name: "link image inside",
    markdown: "[![alt](https://example.com/a.png)](https://example.com)",
    expected: "[![alt](https://example.com/a.png)](https://example.com)",
  },
  {
    name: "autolink angle",
    markdown: "<https://example.com/a?b=1&c=2>",
    expected: "<https://example.com/a?b=1&c=2>",
  },
  {
    name: "autolink email angle",
    markdown: "<user@example.com>",
    expected: "<user@example.com>",
  },
  {
    name: "autolink bare",
    markdown: "Visit https://example.com/path now.",
    expected: "Visit <https://example.com/path> now.",
  },
  {
    name: "autolink www",
    markdown: "Visit www.example.com now.",
    expected: "Visit [www.example.com](http://www.example.com) now.",
  },
  {
    name: "autolink email bare",
    markdown: "Mail user@example.com now.",
    expected: "Mail <user@example.com> now.",
  },
  {
    name: "autolink trailing paren",
    markdown: "(see https://example.com/a_(b))",
    expected: "(see <https://example.com/a_(b)>)",
  },
  {
    name: "autolink trailing punct",
    markdown: "See https://example.com/a. Then",
    expected: "See <https://example.com/a>. Then",
  },
  {
    name: "link precedence html",
    markdown: "[a <b>c</b>](https://example.com)",
    expected: "[a <b>c</b>](https://example.com)",
  },
  {
    name: "image inline",
    markdown: "![alt text](https://example.com/a.png)",
    expected: "![alt text](https://example.com/a.png)",
  },
  {
    name: "image title",
    markdown: "![alt text](https://example.com/a.png \"Title\")",
    expected: "![alt text](https://example.com/a.png \"Title\")",
  },
  {
    name: "image empty alt",
    markdown: "![](https://example.com/a.png)",
    expected: "![](https://example.com/a.png)",
  },
  {
    name: "image parentheses",
    markdown: "![alt](https://example.com/a_(b).png)",
    expected: "![alt](https://example.com/a_\\(b\\).png)",
  },
  {
    name: "image entity title",
    markdown: "![alt](https://example.com/a.png \"A &amp; B\")",
    expected: "![alt](https://example.com/a.png \"A & B\")",
  },
  {
    name: "image reference",
    markdown: "![alt][ref]\n\n[ref]: https://example.com/a.png",
    expected: "![alt](https://example.com/a.png)",
  },
  {
    name: "image html width",
    markdown: "<img src=\"https://example.com/a.png\" width=\"120\" height=\"80\">",
    expected: "<img src=\"https://example.com/a.png\" alt=\"\" width=\"120\" height=\"80\" />",
  },
  {
    name: "escapes punctuation",
    markdown: "\\*not italic\\* \\_not italic\\_ \\[not link\\]",
    expected: "\\*not italic\\* \\_not italic\\_ \\[not link\\]",
  },
  {
    name: "escapes backslash",
    markdown: "backslash \\\\ here",
    expected: "backslash \\\\ here",
  },
  {
    name: "entities named",
    markdown: "&amp; &lt; &gt; &quot; &copy;",
    expected: "& < > \" ©",
  },
  {
    name: "entities numeric",
    markdown: "&#39; &#x27; &#169;",
    expected: "' ' ©",
  },
  {
    name: "math inline",
    markdown: "Inline $E = mc^2$ math",
    expected: "Inline $E = mc^2$ math",
  },
  {
    name: "math inline dollar currency",
    markdown: "Costs $5 and $10 today",
    expected: "Costs $5 and $10 today",
  },
  {
    name: "math inline paren",
    markdown: "Inline \\(a + b\\) math",
    expected: "Inline \\(a + b\\) math",
  },
  {
    name: "math inline double dollar",
    markdown: "Inline $$a + b$$ math",
    expected: "Inline $$a + b$$ math",
  },
  {
    name: "raw inline html",
    markdown: "Text with <span class=\"x\">inline html</span> here",
    expected: "Text with <span class=\"x\">inline html</span> here",
  },
  {
    name: "raw inline html attrs",
    markdown: "Text with <kbd>Ctrl</kbd> and <br> here",
    expected: "Text with <kbd>Ctrl</kbd> and <br> here",
  },
  {
    name: "inline comment",
    markdown: "Text <!-- note --> here",
    expected: "Text <!-- note --> here",
  },
  {
    name: "highlight",
    markdown: "==highlighted== text",
    expected: "==highlighted== text",
  },
  {
    name: "superscript",
    markdown: "x^2^ and a^b^",
    expected: "x^2^ and a^b^",
  },
  {
    name: "subscript",
    markdown: "H~2~O and x~i~",
    expected: "H~2~O and x~i~",
  },
  {
    name: "underline html",
    markdown: "<u>underlined</u> text",
    expected: "<u>underlined</u> text",
  },
  {
    name: "kbd html",
    markdown: "Press <kbd>Ctrl</kbd>",
    expected: "Press <kbd>Ctrl</kbd>",
  },
  {
    name: "emphasis mixed script",
    markdown: "中文*italic*中文 and 中文__bold__中文",
    expected: "中文*italic*中文 and 中文__bold__中文",
  },
  {
    name: "nested list quote roundtrip",
    markdown: "- item\n\n  > quote\n\n  > quote two",
    expected: "- item\n\n  > quote\n\n  > quote two",
  },
  {
    name: "list in quote ordered",
    markdown: "> 1. one\n> 2. two",
    expected: "> 1. one\n> 2. two",
  },
  {
    name: "quote in list bullet",
    markdown: "- item\n\n  > quoted line",
    expected: "- item\n\n  > quoted line",
  },
  {
    name: "list with heading",
    markdown: "- item\n\n  ## heading",
    expected: "- item\n\n  ## heading",
  },
  {
    name: "list multiple paragraphs",
    markdown: "- first paragraph\n\n  second paragraph",
    expected: "- first paragraph\n\n  second paragraph",
  },
  {
    name: "empty document",
    markdown: "",
    expected: "",
  },
  {
    name: "whitespace only",
    markdown: "   \n\n  ",
    expected: "",
  },
  {
    name: "blank between paragraphs",
    markdown: "para one\n\n\n\npara two",
    expected: "para one\n\npara two",
  },
  {
    name: "trailing spaces",
    markdown: "line one   \nline two",
    expected: "line one\\\nline two",
  },
  {
    name: "html entity in link",
    markdown: "[x](https://example.com/?a=1&amp;b=2)",
    expected: "[x](https://example.com/?a=1\\&b=2)",
  },
  {
    name: "escape in table",
    markdown: "| a | b |\n| --- | --- |\n| \\| | *x* |",
    expected: "| a  | b   |\n| -- | --- |\n| \\| | *x* |",
  },
  {
    name: "table alignment padding",
    markdown: "| left | center | right |\n| :--- | :---: | ---: |\n| a | b | c |",
    expected: "| left | center | right |\n| :--- | :----: | ----: |\n| a    |    b   |     c |",
  },
  {
    name: "html table block",
    markdown: "<table><tr><td>one</td><td>two</td></tr></table>",
    expected: "<table><tr><td>one</td><td>two</td></tr></table>",
  },
  {
    name: "multiple blocks",
    markdown: "# Title\n\nParagraph one.\n\n- item one\n- item two\n\n```js\nconst x = 1;\n```\n\n> quote\n\n| a | b |\n| --- | --- |\n| 1 | 2 |",
    expected: "# Title\n\nParagraph one.\n\n- item one\n- item two\n\n```js\nconst x = 1;\n```\n\n> quote\n\n| a | b |\n| - | - |\n| 1 | 2 |",
  },
];
