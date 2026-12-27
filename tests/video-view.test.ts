/**
 * `node_modules/@nota-md/core/src/editor/video-view.ts`（图片语法指向视频时画成播放器）的**可运行**测试集。
 * 2026-09-28 写，与那个文件同批落地。
 *
 * # 跑法
 *
 * ```sh
 * npx esbuild tests/video-view.test.ts --bundle --platform=node --format=esm \
 *   --alias:@=./src --outfile=/tmp/nota-tests/video-view.mjs
 * node /tmp/nota-tests/video-view.mjs
 * ```
 *
 * # 这份测试盯的是什么
 *
 * - **第一组是判据**（纯函数）：哪个地址算视频。这里面**全是"写错了不报错、
 *   只是时灵时不灵"的坑**——尤其是带查询串那条（`a.mp4?t=3`，见下）。
 * - **第二组是那张后缀单子本身**：写成 `".mp4"`（多点）或者 `"MP4"`（大写）
 *   都会让它**永远判不出来**，而没有任何东西会抱怨。
 * - **第三组是"挂上了没有"**：NodeView 本体在本仓**测不了**（没有 DOM），
 *   但"写完了没接上"是这一批最容易发生、也最贵的一类错——三种实例少接一处，
 *   症状就是某一块地方还画着破图标。所以这一组去**读源码**：`create.ts` 里
 *   得真的 `.use()` 了、`main.tsx` 里得真的引了那份 CSS、内置文档主题里得
 *   真的有那条 `video`（导出那条路只认元素选择器）。
 *
 * # ⚠️ 这份测试**证明不了**什么
 *
 * - ⚠️ **「`![](a.mp4)` 在屏幕上真的变成播放器了」没验**：`document.createElement`
 *   那一整条路要有真 DOM 才跑得起来（本仓没有 jsdom）。**播放、点一下选中、
 *   拖进度条、全屏**这四件事同样只能开窗目检（`docs/07` 第 88 项）。
 * - ⚠️ **「导出的 HTML 里真的有 `<video>`」没验**：那是 `editor/export.ts` 摘
 *   `innerHTML` 的结果，要靠离屏实例 ＋ 真 DOM，同上一批。
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fromMarkdown } from "mdast-util-from-markdown";

import {
  videoExtensions,
  isVideoSource,
  imageDraftCollapsedText,
  imageDraftEligible,
  imageDraftParts,
  imageMarkdownSource,
  imageSourceSelectionRange,
  parseImageMarkdownSource,
} from "@nota-md/core/editor/video-view";
import {
  imageFromHtmlOnly,
  normalizeImageHtmlNodes,
} from "@nota-md/core/editor/image-attrs";
import { htmlImageSource } from "@nota-md/core/editor/image-source-schema";

/* ── 一支极小的测试工装（与 `file-kind.test.ts` 同一套长相）── */

let pass = 0;
let fail = 0;
const failed: string[] = [];

function testCase(name: string, body: () => void): void {
  try {
    body();
    pass++;
    console.log(`  ✔ ${name}`);
  } catch (e) {
    fail++;
    failed.push(name);
    console.log(`  ✘ ${name}`);
    console.log(`      ${e instanceof Error ? e.message : String(e)}`);
  }
}

function group(name: string): void {
  console.log(`\n【${name}】`);
}

function equal(actual: unknown, expected: unknown, description: string): void {
  if (actual !== expected) {
    throw new Error(
      `${description}：期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`,
    );
  }
}

function read(phaseCorrect: string): string {
  return readFileSync(join(...phaseCorrect.split("/")), "utf8");
}

/* ── 一、判据 ───────────────────────────────────────────────────────── */

group("一、哪个地址算视频");

testCase("那四个后缀都认（大写小写一样认）", () => {
  for (const tail of videoExtensions) {
    equal(isVideoSource(`x.${tail}`), true, `.${tail}`);
    equal(isVideoSource(`x.${tail.toUpperCase()}`), true, `.${tail} 大写`);
  }
});

testCase("⚠️ 带查询串／片段的那种也算（先切掉再取后缀）", () => {
  // ⚠️ 这是这一格**最容易写错**的地方，而且症状很迷惑：不带参数的能播、
  // 带了参数的变回破图标——用户会以为"视频支持时灵时不灵"。
  // `#t=3` 那种是 Media Fragments（从第 3 秒起播），浏览器自己认。
  equal(isVideoSource("a.mp4?t=3"), true, "查询串");
  equal(isVideoSource("a.mp4#t=3"), true, "片段");
  equal(isVideoSource("https://x.test/a/b.mp4?t=3&v=2#t=5"), true, "全都有");
  equal(isVideoSource("a.webm?v=1"), true, "另一种后缀也走同一条路");
});

testCase("⚠️ 图片一律不认（这条判错了就是把一张图当视频播）", () => {
  for (const tail of [
    "png",
    "jpg",
    "jpeg",
    "gif",
    "webp",
    "svg",
    "avif",
    "bmp",
  ]) {
    equal(isVideoSource(`x.${tail}`), false, `.${tail}`);
  }
});

testCase(
  "⚠️ `.mov` / `.mkv` / `.avi` **有意的**不认（容器里的编码不保证播得动）",
  () => {
    // ⚠️ 认了它们、而 WebKitGTK 播不动时的产物是**一块黑框**——比一张破图标更糟：
    // 破图标至少还写着 `alt`。这条判据的理由写在源码里那个常量上，别顺手放宽。
    for (const tail of ["mov", "mkv", "avi", "flv", "wmv"]) {
      equal(isVideoSource(`x.${tail}`), false, `.${tail}`);
    }
  },
);

testCase("点开头的隐藏文件不算（`.bashrc` 没有后缀）", () => {
  equal(isVideoSource(".mp4"), false, "整个名字就是一个点开头的");
  equal(isVideoSource("/home/x/.mp4"), false, "带路径的");
  equal(isVideoSource(""), false, "空串");
});

testCase("没有后缀、或者后缀在目录那一段，都不算", () => {
  equal(isVideoSource("a"), false, "没有点");
  equal(isVideoSource("/a.mp4/b"), false, "点只在目录里");
  equal(isVideoSource("https://x.test/video"), false, "一个没后缀的网址");
});

testCase("路径、相对路径、`data:` 一律只看尾巴", () => {
  equal(isVideoSource("/tmp/素材/演示.MP4"), true, "绝对路径 ＋ 大写");
  equal(isVideoSource("./sub/演示.mp4"), true, "相对路径");
  equal(isVideoSource("C:\\素材\\演示.webm"), true, "反斜杠分隔");
});

/* ── 二、那张后缀单子本身 ───────────────────────────────────────────── */

group("二、后缀单子");

testCase("⚠️ 每条都必须是**小写、不带点**的裸后缀", () => {
  // ⚠️ 写成 `".mp4"`（带点）或 `"MP4"`（大写）的后果不是报错，是**永远判不出来**
  // ——而这个模块里没有任何东西会因此抱怨。
  if (videoExtensions.length === 0) throw new Error("空单子");
  for (const tail of videoExtensions) {
    if (tail !== tail.toLowerCase()) throw new Error(`这条不是小写：${tail}`);
    if (tail.startsWith(".")) throw new Error(`这条带了点：${tail}`);
    if (tail.trim() !== tail)
      throw new Error(`这条首尾有空白：${JSON.stringify(tail)}`);
  }
});

testCase("⚠️ 没有重复项（重复不清不楚，还说明有人复制粘贴时没看）", () => {
  equal(
    new Set(videoExtensions).size,
    videoExtensions.length,
    "去重之后的条数",
  );
});

/* ── 三、⚠️ 挂上了没有（NodeView 本体在这儿测不了）────────────────── */

group("三、⚠️ 三处接线（读源码）");

testCase(
  "`assemble.ts` 真的把文档路径交给 `.use(视频视图(文档路径))` 了",
  () => {
    // ⚠️ 写完不接的症状：`![](a.mp4)` 还画着破图标，而代码"看起来写完了"。
    // ⚠️ 2026-10-07：读的文件从 `create.ts` 换成了 `assemble.ts`——整条 `.use()`
    //    链搬去了那边（`docs/07` 第 89 项），"挂了没有"这件事只有那边答得了。
    const source = read("node_modules/@nota-md/core/src/editor/assemble.ts");
    if (!source.includes('from "./video-view"'))
      throw new Error("assemble.ts 没有引 video-view");
    if (!source.includes(".use(videoView(documentPath))"))
      throw new Error("assemble.ts 引了但没把当前文档路径交给视频/图片视图");
  },
);

testCase("`main.tsx` 真的引了包含视频样式的 Core 编辑器样式", () => {
  // ⚠️ 漏引**不报错**，只是编辑区里那段视频不缩、把正文列顶宽。
  const source = read("src/main.tsx");
  if (!source.includes('import "@nota-md/core/editor.css"'))
    throw new Error("main.tsx 里没有 import @nota-md/core/editor.css");
  const videoStyles = read("node_modules/@nota-md/core/src/styles/video.css");
  if (!videoStyles.includes(".nota-video"))
    throw new Error("Core 编辑器样式没有包含视频规则");
});

testCase("⚠️ 内置文档主题里有那条 `video`（导出那条路全靠它）", () => {
  // ⚠️ 导出会把 `nota-` 开头的类名全摘掉（`editor/export.ts`），所以
  // `node_modules/@nota-md/core/src/styles/video.css` 里那条选择器在导出的 HTML 里**一个字都匹配不上**。
  // 2026-10-18 起安装包只内置 Adwaita；深色主题由同一份 theme.css 拼接颜色
  // 补丁，因此排版规则只存在于这一份。漏掉时症状是导出后视频顶宽。
  const source = read("src/styles/themes/adwaita/theme.css");
  if (!/^video \{/m.test(source) && !/^img,\nvideo \{/m.test(source))
    throw new Error("themes/adwaita/theme.css 里没有 video 那条");
});

group("四、图片的 Markdown 源文行");

testCase("图片源码内联编辑，不创建 textarea/input", () => {
  const view = read("node_modules/@nota-md/core/src/editor/video-view.ts");
  const edit = read("node_modules/@nota-md/core/src/editor/image-source-edit.ts");
  const css = read("node_modules/@nota-md/core/src/styles/video.css");
  if (view.includes('document.createElement("textarea")'))
    throw new Error("图片源码仍使用 textarea");
  if (view.includes('className = "nota-image-source"'))
    throw new Error("图片仍保留独立 textarea 源文框");
  if (!view.includes('initial.mediaBody.addEventListener("mousedown"'))
    throw new Error("点击图片没有进入内联源码编辑");
  if (!view.includes("openImageSourceEdit("))
    throw new Error("图片节点没有调用内联源码编辑器");
  if (!edit.includes('content: "text*"'))
    throw new Error("图片源码节点不是可编辑文本节点");
  if (!edit.includes("contentStart + clampedStart"))
    throw new Error("进入源码编辑时没有应用选区范围");
  if (!css.includes(".nota-image-source-text"))
    throw new Error("图片源码文本没有样式");
});

testCase("空目标显示输入图片路径与选择本地图片两个按钮", () => {
  const view = read("node_modules/@nota-md/core/src/editor/video-view.ts");
  const css = read("node_modules/@nota-md/core/src/styles/video.css");
  for (const marker of [
    'draftBody.className = "nota-image-draft"',
    'draftInput.className = "nota-image-btn nota-image-draft-input"',
    'draftInput.textContent = t("Enter image path")',
    'draftPick.className = "nota-image-btn nota-image-draft-pick"',
    'draftPick.title = t("Select local image")',
    "corePickImage()",
    "openImageSourceEdit(",
    "imageDraftParts(node)",
  ]) {
    if (!view.includes(marker)) throw new Error(`missing ${marker}`);
  }
  for (const marker of [
    ".nota-image-draft-input",
    ".nota-image-draft-pick",
    ".nota-image-btn",
  ]) {
    if (!css.includes(marker)) throw new Error(`missing draft style ${marker}`);
  }
  if (view.includes('className = "nota-image-draft-src"'))
    throw new Error("空目标仍是常驻输入框");
  if (view.includes("placeholder ="))
    throw new Error("空目标仍使用 placeholder 输入框");
});

testCase("图片不再有悬停删除按钮，隐藏图片不会被作者样式顶出来", () => {
  const view = read("node_modules/@nota-md/core/src/editor/video-view.ts");
  const css = read("node_modules/@nota-md/core/src/styles/video.css");
  const exportSource = read("node_modules/@nota-md/core/src/editor/export.ts");
  if (view.includes("nota-media-delete"))
    throw new Error("图片节点仍创建删除按钮");
  if (css.includes("nota-media-delete"))
    throw new Error("样式仍包含悬停删除按钮");
  if (exportSource.includes("nota-media-delete"))
    throw new Error("导出仍清理已删除的关闭按钮");
  if (!css.includes(".nota-image > img[hidden]"))
    throw new Error("没有显式隐藏空/失败图片，破图 alt 会露出来");
  if (!css.includes(".nota-image.has-media-error > img"))
    throw new Error("加载失败没有隐藏图片");
  if (!view.includes('className = "nota-media-error"'))
    throw new Error("图片加载失败警告节点缺失");
  if (!view.includes('addEventListener("error"'))
    throw new Error("图片加载失败没有被监听");
  if (!css.includes(".nota-media-error"))
    throw new Error("图片加载失败警告没有样式");
  if (!css.includes("zoom: var(--nota-image-zoom, 1)"))
    throw new Error("图片缩放样式缺失");
  if (!view.includes("imageDraftEligible(node)"))
    throw new Error("空目标按钮没有限制为纯 Markdown 图片");
});

testCase("图片源码与链接源码共用图片解析规则", () => {
  const edit = read("node_modules/@nota-md/core/src/editor/image-source-edit.ts");
  const link = read("node_modules/@nota-md/core/src/editor/link-source-reveal.ts");
  for (const source of [edit, link]) {
    if (!source.includes("parseImageMarkdownSource"))
      throw new Error("源码收束时没有解析图片语法");
  }
  if (!link.includes("nota-inline-image-source"))
    throw new Error("链接源码里的图片 Markdown 没有单独样式");
  if (!link.includes("parseImageMarkdownSource(text)"))
    throw new Error("链接源码的 DOM 修补仍会把前置 ! 拆回链接");
});

testCase("图片源码编辑不强制滚动", () => {
  const view = read("node_modules/@nota-md/core/src/editor/video-view.ts");
  const edit = read("node_modules/@nota-md/core/src/editor/image-source-edit.ts");
  equal(view.includes("view.focus()"), false, "图片节点仍调用滚动聚焦");
  equal(view.includes("scrollIntoView()"), false, "图片节点仍强制 scrollIntoView");
  equal(edit.includes("scrollIntoView()"), false, "源码节点仍强制 scrollIntoView");
  equal(
    edit.includes("focus({ preventScroll: true })"),
    true,
    "源码节点没有阻止滚动",
  );
});

testCase("图片源码采用内联等宽文本并保留光标颜色", () => {
  const css = read("node_modules/@nota-md/core/src/styles/video.css");
  if (
    !/\.nota-image-source-text[^{}]*\{[\s\S]*?font-family:\s*var\(--font-mono\)/s.test(
      css,
    )
  )
    throw new Error("图片源码没有使用等宽字体");
  if (
    !/\.nota-image-source-text[^{}]*\{[\s\S]*?white-space:\s*pre-wrap;[\s\S]*?overflow-wrap:\s*anywhere;/s.test(
      css,
    )
  )
    throw new Error("图片源码没有自然换行");
  if (
    !/\.nota-image-source-text[^{}]*\{[\s\S]*?caret-color:\s*var\(--accent\)/s.test(
      css,
    )
  )
    throw new Error("图片源码没有恢复光标颜色");
});

testCase("源码模式下的图片语法按完整括号识别", () => {
  const input = read("node_modules/@nota-md/core/src/editor/image-markdown-input.ts");
  if (input.includes("explicitImageDraftAtCursor"))
    throw new Error("仍在输入左括号时提前改写为图片");
  if (input.includes("consumesNext"))
    throw new Error("仍在为半截图片语法虚拟补右括号");
  if (!input.includes("imageMarkdownMatchesInText"))
    throw new Error("缺少完整图片语法扫描");
  if (!input.includes("imageEditsInBlock"))
    throw new Error("缺少按段落转换图片语法的路径");
  if (!input.includes('selection.from < to &&'))
    throw new Error("缺少光标在源码内时不转换的保护");
});

testCase("源文解析保留 alt、地址和可选标题", () => {
  equal(
    JSON.stringify(parseImageMarkdownSource('![图](docs/a.png "标题")')),
    JSON.stringify({
      alt: "图",
      src: "docs/a.png",
      title: "标题",
      syntax: "markdown",
      zoom: 100,
    }),
    "完整图片语法",
  );
  equal(
    JSON.stringify(parseImageMarkdownSource("![](a.png)")),
    JSON.stringify({
      alt: "",
      src: "a.png",
      title: "",
      syntax: "markdown",
      zoom: 100,
    }),
    "空 alt/标题",
  );
  equal(parseImageMarkdownSource("not an image"), null, "坏语法必须拒绝");
});

testCase("clicking an HTML image selects its complete source", () => {
  const source = '<img src="a.png" alt="A" />';
  equal(
    JSON.stringify(
      imageSourceSelectionRange(source, {
        alt: "A",
        syntax: "html",
        zoom: 100,
      }),
    ),
    JSON.stringify({ start: 0, end: source.length }),
    "HTML image range",
  );
  equal(
    JSON.stringify(
      imageSourceSelectionRange("![A](a.png)", {
        alt: "A",
        syntax: "markdown",
        zoom: 100,
      }),
    ),
    JSON.stringify({ start: 2, end: 3 }),
    "Markdown image alt range",
  );
});


testCase("empty image destination becomes a draft source row", () => {
  equal(
    JSON.stringify(parseImageMarkdownSource("![github]()")),
    JSON.stringify({
      alt: "github",
      src: "",
      title: "",
      syntax: "markdown",
      zoom: 100,
    }),
    "empty image destination",
  );
  const node = {
    attrs: {
      src: "",
      alt: "github",
      title: "",
      syntax: "markdown",
      zoom: 100,
      width: "",
      height: "",
    },
  } as never;
  equal(imageMarkdownSource(node), "![github]()", "draft serialization");
  equal(imageDraftParts(node).before, "![github](", "draft prefix");
  equal(imageDraftParts(node).after, ")", "draft suffix");
  equal(imageDraftCollapsedText(node), "![github]", "collapsed draft");
  equal(imageDraftEligible(node), true, "plain markdown draft");
  equal(
    imageDraftEligible({
      attrs: { ...node.attrs, syntax: "html" },
    } as never),
    false,
    "html image is not a draft",
  );
});

testCase("host owns local image picking with a browser fallback", () => {
  const host = read("node_modules/@nota-md/core/src/editor/core-host.ts");
  if (!host.includes("pickImage?: () => Promise<NotaCorePickedImage | null>"))
    throw new Error("Core host has no image picker callback");
  if (!host.includes("function browserImagePicker()"))
    throw new Error("Core host has no browser file-input fallback");
  const shell = read("src/ui/useImageInsert.ts");
  for (const marker of [
    "pickImageForEditor",
    'api.image.place(docId, { kind: "path", path })',
  ]) {
    if (!shell.includes(marker)) throw new Error(`missing shell image picker marker ${marker}`);
  }
  for (const file of [
    "src/App.tsx",
    "src/ui/EditorArea.tsx",
    "src/ui/EditorPane.tsx",
    "src/ui/pane-editors.ts",
  ]) {
    if (!read(file).includes("pickImage")) {
      throw new Error(`${file} does not forward the image picker callback`);
    }
  }
});

testCase("HTML containing only an image uses the Markdown image model", () => {
  equal(
    JSON.stringify(
      imageFromHtmlOnly('<img src="a.png" alt="Example" title="Title" />'),
    ),
    JSON.stringify({
      src: "a.png",
      alt: "Example",
      title: "Title",
      zoom: 100,
      syntax: "html",
      width: "",
      height: "",
    }),
    "standalone image tag",
  );
  equal(
    JSON.stringify(imageFromHtmlOnly("<p><img src='b.png' alt='Second'></p>")),
    JSON.stringify({
      src: "b.png",
      alt: "Second",
      title: "",
      zoom: 100,
      syntax: "html",
      width: "",
      height: "",
    }),
    "paragraph image wrapper",
  );
  equal(
    JSON.stringify(
      imageFromHtmlOnly('<div><img src="c.png" alt="Third"></div>'),
    ),
    JSON.stringify({
      src: "c.png",
      alt: "Third",
      title: "",
      zoom: 100,
      syntax: "html",
      width: "",
      height: "",
    }),
    "div image wrapper",
  );
  equal(
    imageFromHtmlOnly('<img src="a.png"> caption'),
    null,
    "html with extra content",
  );
  equal(
    imageFromHtmlOnly('<img src="a.png" style="zoom:67%;">')?.zoom,
    67,
    "HTML zoom",
  );
  equal(
    JSON.stringify(
      imageFromHtmlOnly(
        '<img src="a.png" alt="Sized" width="92" height="48" />',
      ),
    ),
    JSON.stringify({
      src: "a.png",
      alt: "Sized",
      title: "",
      zoom: 100,
      syntax: "html",
      width: "92",
      height: "48",
    }),
    "HTML image size",
  );
  equal(
    htmlImageSource({
      src: "a&b.png",
      alt: 'A "quote"',
      title: "",
      zoom: 150,
      syntax: "html",
    }),
    '<img src="a&amp;b.png" alt="A &quot;quote&quot;" style="zoom:150%;" />',
    "HTML serialization",
  );
  equal(
    htmlImageSource({
      src: "a.png",
      alt: "Sized",
      title: "",
      width: "92",
      height: "48",
      syntax: "html",
      zoom: 100,
    }),
    '<img src="a.png" alt="Sized" width="92" height="48" />',
    "HTML image size serialization",
  );
  const tree = fromMarkdown(
    '<img src="a.png" alt="Example" title="Title" />',
  ) as {
    children: Array<{
      type: string;
      children?: Array<{
        type: string;
        url?: string;
        alt?: string;
        title?: string;
      }>;
    }>;
  };
  normalizeImageHtmlNodes(tree as never);
  equal(tree.children[0]?.type, "paragraph", "root HTML image wrapper");
  equal(tree.children[0]?.children?.[0]?.type, "image", "root HTML image node");
  equal(
    tree.children[0]?.children?.[0]?.url,
    "a.png",
    "root HTML image source",
  );
});

/* ── 收尾 ─────────────────────────────────────────────────────────────── */

console.log(`\n${"─".repeat(64)}`);
console.log(`通过 ${pass} 条，失败 ${fail} 条`);
if (fail) {
  console.log(`失败的：\n  - ${failed.join("\n  - ")}`);
  process.exitCode = 1;
}
