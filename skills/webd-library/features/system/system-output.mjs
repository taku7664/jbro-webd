// system-output.mjs — 프로젝트 디자인 시스템 출력. 토큰(WebD/tokens)과 컴포넌트 마스터(WebD/components 등)로
// 다른 프로젝트·개발자가 쓰는 파일을 만든다. 편집기 파일 메뉴 "디자인 시스템 출력"과 CLI system build가 함께 쓴다.
//   tokens.css        CSS 변수(라이트 :root, 다크 [data-theme="dark"]·시스템 다크)
//   tailwind.css      Tailwind v4 @theme(기본 모드 값) + tokens.css 불러오기
//   tokens.json       모드를 한 파일로 묶은 DTCG
//   DESIGN.md         토큰 표·대비·컴포넌트 목록과 쓰는 규칙
//   styleguide.html   토큰 견본과 컴포넌트 변형 매트릭스를 한 페이지로(파일 하나로 열림)
//   components/*.html 컴포넌트마다 CSS + 기본 인스턴스 HTML 조각
// 다시 만들면 생성 기록(.webd-system.json)에 있고 내용이 그대로인 파일만 덮어쓰고, 사라진 컴포넌트 조각도 그런 것만 지운다.
import {createHash, randomUUID} from "node:crypto";
import {existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "node:fs";
import {basename, dirname, join, relative} from "node:path";
import {studioModule} from "../../scripts/studio-link.mjs";
import {matrixHtml} from "../../ui/component-matrix.mjs";
import {componentCss, formatVariants, instanceHtml} from "../../ui/components.mjs";
import {loadComponents} from "../components/project-components.mjs";
import {PRESET_FOLDER} from "../document/project-settings.mjs";
import {loadProjectTokens} from "../tokens/project-tokens.mjs";
import {layerCss} from "../tokens/token-block.mjs";

const MARK = "webd-system";
const fail = (message, code) => Object.assign(new Error(message), {code});
const escapeText = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = text => escapeText(text).replace(/"/g, "&quot;");
const cell = text => String(text).replace(/\|/g, "\\|");

/** 기본 출력 폴더 */
export const systemFolder = root => join(root, PRESET_FOLDER, "system");

/** 토큰 줄: 경로·이름·타입·모드별 CSS 값 */
function tokenRows(project, {cssName, cssValue}) {
  const [base, ...rest] = project.modes;
  if (!base) return [];
  const css = (mode, path) => {
    const token = mode.tokens.get(path);
    return !token || token.problems.length || token.value === null ? null : cssValue(token.type, token.value);
  };
  return [...base.tokens.values()]
      .filter(token => !token.problems.length && token.value !== null)
      .map(token => ({
             path: token.path,
             name: cssName(token.path),
             type: token.type,
             alias: token.aliasOf,
             values: [css(base, token.path), ...rest.map(mode => css(mode, token.path))],
             description: token.description ?? ""
           }));
}

const GROUPS = [
  ["색", row => row.type === "color" && row.path.startsWith("color.")], ["기본 색", row => row.type === "color"],
  ["글자", row => ["fontFamily", "fontWeight"].includes(row.type) || /^(font|text)\./.test(row.path)],
  ["간격", row => row.type === "dimension" && /^(space|gap)\./.test(row.path)],
  ["반경", row => /^radius\./.test(row.path)], ["그림자", row => row.type === "shadow"],
  ["브레이크포인트", row => /^breakpoint\./.test(row.path)],
  ["모션", row => ["duration", "cubicBezier"].includes(row.type)], ["그 밖", () => true]
];
/** 표마다 한 번만 나오게 앞 그룹부터 나눈다 */
function grouped(rows) {
  const left = new Set(rows);
  return GROUPS
      .map(([title, test]) => {
        const items = [...left].filter(test);
        items.forEach(row => left.delete(row));
        return [title, items];
      })
      .filter(([, items]) => items.length);
}

function designMd(name, project, rows, masters, usage, {parseColor, contrast}) {
  const modes = project.modes.map(mode => mode.name);
  const hex = text => {
    const color = text && parseColor(text);
    return color && color.alpha === 1 ? "#" + color.rgb.map(c => c.toString(16).padStart(2, "0")).join("") : null;
  };
  const bg = rows.find(row => row.path === "color.bg");
  const ratio = (row, i) => {
    const a = hex(row.values[i]), b = bg && hex(bg.values[i]);
    return a && b && row !== bg ? contrast(a, b).toFixed(2) : "";
  };
  const lines = [
    `<!-- ${MARK} -->`, `# ${name} 디자인 시스템`, "",
    `WebD Studio가 \`${
        PRESET_FOLDER}/tokens\`와 컴포넌트 마스터에서 만든 문서예요. 이 파일을 고치지 말고 토큰·컴포넌트를 고친 뒤 다시 만드세요.`,
    "", "## 쓰는 규칙", "",
    "- 색·간격·반경·글자 크기·그림자는 직접 값 대신 `var(--토큰)`을 써요. 토큰 밖 값은 `tokens lint`로 찾고 `tokens fix --exact`로 바꿔요.",
    `- 모드는 ${modes.join("·")}예요. \`<html data-theme="dark">\`이거나 시스템이 다크면 다크 값이 적용돼요.`,
    "- 색 토큰 표의 대비는 같은 모드의 `color.bg`에 대한 WCAG 대비예요. 본문 글자는 4.5 이상을 써요.",
    "- 컴포넌트는 마스터를 고치면 `components sync`로 모든 인스턴스가 따라와요. 인스턴스에서 바꾼 글자·슬롯은 남아요.",
    ""
  ];
  for (const [title, items] of grouped(rows)) {
    const color = items[0].type === "color";
    lines.push(`## ${title}`, "");
    const head = ["토큰", "CSS 변수", ...modes, ...(color && bg ? modes.map(mode => `대비(${mode})`) : [])];
    lines.push(`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`);
    for (const row of items)
      lines.push(`| ${
              [row.path, `\`${row.name}\``, ...row.values.map(v => v === null ? "" : `\`${cell(v)}\``),
               ...(color && bg ? modes.map((_, i) => ratio(row, i)) : [])]
                  .join(" | ")} |`);
    lines.push("");
  }
  lines.push("## 컴포넌트", "");
  if (!masters.length) lines.push("아직 컴포넌트 마스터가 없어요.", "");
  for (const master of masters) {
    const used = (usage.get(master.name) ?? []).reduce((n, u) => n + u.count, 0);
    lines.push(
        `### ${master.name}`, "", `- 마스터: \`${master.file}\``, `- 조각: \`components/${master.name}.html\``,
        `- 변형: ${master.variants.length ? "`" + formatVariants(master.variants) + "`" : "없음"}`,
        `- 슬롯: ${master.slots.length ? master.slots.map(s => "`" + s + "`").join(", ") : "없음"}`,
        `- 쓰는 곳: ${used}곳`, "", "```html", instanceHtml(master), "```", "");
  }
  return lines.join("\n");
}

const SWATCH_CSS = `
.sg { max-width: 72rem; margin: 0 auto; padding: 32px 24px 64px; font: 15px/1.5 system-ui, sans-serif; color: var(--color-text, #1c2024); background: var(--color-bg, #fff); }
.sg h1 { margin: 0 0 8px; font-size: 28px; }
.sg h2 { margin: 40px 0 12px; font-size: 20px; }
.sg-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.sg-theme { font: inherit; padding: 6px 12px; border: 1px solid var(--color-border, #d9dce1); border-radius: 8px; background: var(--color-surface, #f6f7f9); color: inherit; cursor: pointer; }
.sg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
.sg-swatch { border: 1px solid var(--color-border, #d9dce1); border-radius: 8px; overflow: hidden; font-size: 12px; }
.sg-swatch i { display: block; height: 56px; }
.sg-swatch div { padding: 6px 8px; }
.sg-swatch code, .sg-row code { font: 12px/1.4 ui-monospace, monospace; word-break: break-all; }
.sg-row { display: flex; align-items: center; gap: 16px; padding: 8px 0; border-top: 1px solid var(--color-border, #d9dce1); }
.sg-row > code { flex: 0 0 14rem; }
.sg-bar { height: 12px; background: var(--color-action, #2f6feb); border-radius: 2px; }
.sg-box { width: 72px; height: 48px; background: var(--color-surface, #f6f7f9); border: 1px solid var(--color-border, #d9dce1); }
.sg-component h3 { margin: 24px 0 8px; font-size: 16px; }
.sg-component iframe { width: 100%; height: 280px; border: 1px solid var(--color-border, #d9dce1); border-radius: 8px; background: #fff; }
`;

function styleguideHtml(name, project, rows, masters, mastersMap) {
  const sample = row => {
    const v = `var(${row.name})`;
    if (row.type === "color")
      return `<div class="sg-swatch"><i style="background:${v}"></i><div><code>${
          escapeText(
              row.path)}</code><br><code>${escapeText(row.values.filter(Boolean).join(" / "))}</code></div></div>`;
    let demo = "";
    if (/^(space|gap)\./.test(row.path))
      demo = `<div class="sg-bar" style="width:${v}"></div>`;
    else if (/^radius\./.test(row.path))
      demo = `<div class="sg-box" style="border-radius:${v}"></div>`;
    else if (row.type === "shadow")
      demo = `<div class="sg-box" style="box-shadow:${v}"></div>`;
    else if (row.type === "dimension" && /^(font|text)\./.test(row.path))
      demo = `<span style="font-size:${v}">가나다 Aa</span>`;
    else if (row.type === "fontWeight")
      demo = `<span style="font-weight:${v}">가나다 Aa</span>`;
    else if (row.type === "fontFamily")
      demo = `<span style="font-family:${v}">가나다 Aa 123</span>`;
    return `<div class="sg-row"><code>${escapeText(row.path)}</code><code>${escapeText(row.values[0])}</code>${
        demo}</div>`;
  };
  const sections = grouped(rows).map(
      ([title, items]) => `<h2>${escapeText(title)}</h2>${
          items[0].type === "color" ? `<div class="sg-grid">${items.map(sample).join("")}</div>` :
                                      items.map(sample).join("")}`);
  const tokens = layerCss(project.css);
  const components = masters.map(master => {
    const {html} = matrixHtml(master, mastersMap, {tokens});
    return `<section class="sg-component"><h3>${escapeText(master.name)}</h3><iframe title="${
        escapeAttr(master.name)} 매트릭스" loading="lazy" srcdoc="${escapeAttr(html)}"></iframe></section>`;
  });
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${MARK}">
<title>${escapeText(name)} 스타일가이드</title>
<style>${tokens}</style>
<style>${SWATCH_CSS}</style>
</head>
<body class="sg">
<div class="sg-top"><h1>${escapeText(name)} 스타일가이드</h1>${
      project.modes.length > 1 ? `<button class="sg-theme" type="button">모드 바꾸기</button>` : ""}</div>
${sections.join("\n")}
<h2>컴포넌트</h2>
${components.length ? components.join("\n") : "<p>아직 컴포넌트 마스터가 없어요.</p>"}
<script>
const modes = ${JSON.stringify(project.modes.map(mode => mode.name))};
document.querySelector(".sg-theme")?.addEventListener("click", () => {
  const system = modes.includes("dark") && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : modes[0];
  const now = document.documentElement.dataset.theme ?? system;
  document.documentElement.dataset.theme = modes[(modes.indexOf(now) + 1) % modes.length];
});
</script>
</body>
</html>
`;
}

function snippet(master, masters) {
  const html = instanceHtml(master);
  const css = componentCss(`<body>${html}</body>`, masters) || master.css || "";
  return `<!-- ${MARK}: ${master.name}${master.variants.length ? " · 변형 " + formatVariants(master.variants) : ""} -->
<!-- 토큰은 ../tokens.css를 함께 불러오세요. -->
<style>
${css.trim()}
</style>
${html}
`;
}

/**
 * 출력 파일 내용을 만든다(쓰지 않음).
 * @param {string} root 프로젝트 폴더 @returns {Promise<{files: Map<string, string>, name: string, problems: object[]}>}
 */
export async function systemFiles(root) {
  const project = await loadProjectTokens(root);
  if (!project.files.length) throw fail("토큰 파일이 없습니다. tokens init이나 tokens extract로 먼저 만드세요.", 3);
  if (project.problems.some(problem => !problem.path))
    throw fail("토큰 파일을 읽지 못했습니다. tokens check로 확인하세요.", 2);
  const css = await studioModule("tools/tokens/css.mjs");
  const outputs = await studioModule("tools/tokens/outputs.mjs");
  const {parseColor} = await studioModule("tools/tokens/lint.mjs");
  const {contrast} = await studioModule("tools/tokens/palette.mjs");
  const {findProject} = await studioModule("scripts/project.mjs");
  const name = findProject(root).name ?? basename(project.root);
  const {masters: mastersMap, usage} = await loadComponents(project.root);
  const masters = [...mastersMap.values()]
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map(master => ({...master, file: relative(project.root, master.path).split("\\").join("/")}));
  const rows = tokenRows(project, css);
  const files = new Map();
  files.set("tokens.css", `/* ${MARK}: ${name} 디자인 토큰 */\n${project.css}`);
  const tailwind = outputs.tailwindTheme(project.modes[0].tokens);
  files.set(
      "tailwind.css",
      `/* ${MARK}: Tailwind v4 테마. 다크 모드 값은 tokens.css가 덮어써요. */\n@import "tailwindcss";\n${
          tailwind.css}@import "./tokens.css";\n`);
  const warnings = tailwind.collisions.map(
      ({name, paths}) => `Tailwind ${name}: ${paths.join(", ")}이(가) 같은 이름이 돼 ${paths[0]}만 넣었습니다.`);
  files.set("tokens.json", JSON.stringify(outputs.dtcgBundle(project.modes), null, 2) + "\n");
  files.set("DESIGN.md", designMd(name, project, rows, masters, usage, {parseColor, contrast}) + "\n");
  files.set("styleguide.html", styleguideHtml(name, project, rows, masters, mastersMap));
  for (const master of masters)
    files.set(`components/${master.name}.html`, snippet(master, mastersMap));
  return {files, name, problems: project.problems, warnings};
}

// 생성 기록: 출력 폴더의 이 파일에 이 도구가 쓴 파일과 내용 해시를 남긴다. 기록에 있고 내용이 그대로인 파일만
// 이 도구 것으로 본다. 기록이 없거나 다른 해시면(손으로 고친 파일·같은 이름의 다른 파일) 덮지도 지우지도 않는다.
// 파일을 바꾸기 전에 옛 해시와 새 해시를 함께 적어 두고(배열), 다 바꾼 뒤 새 해시만 남긴다. 그래서 중간에 멈춰도
// 이미 바꾼 파일과 아직 못 바꾼 파일 모두 이 도구 것으로 알아본다.
const RECORD = ".webd-system.json";
const RECORD_VERSION = 1;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

function readRecord(folder) {
  const file = join(folder, RECORD);
  if (!existsSync(file)) return {};
  let data;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw fail(`생성 기록을 읽지 못했습니다: ${file}`, 2);
  }
  if (data?.version !== RECORD_VERSION || typeof data.files !== "object" || data.files === null)
    throw fail(`모르는 생성 기록 형식입니다: ${file}`, 2);
  return Object.fromEntries(Object.entries(data.files).map(([path, value]) => [path, [value].flat()]));
}

function writeRecord(folder, files, replace) {
  const file = join(folder, RECORD);
  const bytes = Buffer.from(JSON.stringify({version: RECORD_VERSION, files}, null, 2) + "\n");
  if (!existsSync(file) || !readFileSync(file).equals(bytes)) replace(file, bytes);
}

/** 같은 폴더의 임시 파일에 다 쓴 뒤 바꿔 끼운다. 쓰다 실패해도 원본이 남는다. */
function replaceFile(file, bytes) {
  const temporary = join(dirname(file), `.${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, bytes);
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, {force: true});
  }
}

/**
 * 출력 폴더에 쓴다. 생성 기록에 있고 내용이 그대로인 파일만 덮어쓰고, 사라진 컴포넌트 조각도 그런 것만 지운다.
 * 이 도구가 만들지 않았거나 손으로 고친 같은 이름 파일이 하나라도 있으면 아무것도 쓰지 않고 멈춘다.
 * 지금 내용과 같은 파일은 다시 쓰지 않는다.
 * @param {string} root
 * @param {{out?: string, dryRun?: boolean, replace?: (file: string, bytes: Buffer) => void}} [options]
 *   replace는 파일 하나를 바꿔 끼우는 함수(테스트에서 중간 실패를 만들 때만 바꾼다)
 * @returns {Promise<{root: string, out: string, written: string[], skipped: string[], removed: string[],
 *   warnings: string[], dryRun: boolean}>} skipped: 기록에 없지만 내용이 이미 같아 그대로 둔(이 도구 것이 아닌) 파일
 */
export async function buildSystem(root, {out, dryRun = false, replace = replaceFile} = {}) {
  const {root: projectRootPath} = await loadProjectTokens(root);
  const folder = out ?? systemFolder(projectRootPath);
  const {files, warnings} = await systemFiles(projectRootPath);
  const record = readRecord(folder);
  const current = path => {
    const file = join(folder, path);
    return existsSync(file) ? hash(readFileSync(file)) : null;
  };
  const ours = path => record[path]?.includes(current(path)) ?? false;
  const blocked = [...files]
                      .filter(([path, text]) => {
                        const now = current(path);
                        return now !== null && now !== hash(Buffer.from(text)) && !ours(path);
                      })
                      .map(([path]) => path);
  if (blocked.length)
    throw fail(`이 도구가 만들지 않았거나 손으로 고친 파일이 있어 덮지 않았습니다: ${blocked.join(", ")}`, 2);
  const removed = Object.keys(record).filter(path => !files.has(path) && ours(path));
  // 기록에 없는데 내용이 우연히 같은 파일은 남의 것이라 건드리지도 기록하지도 않는다(다음 출력 때 덮지 않게)
  const skipped = [...files.keys()].filter(path => current(path) !== null && !ours(path));
  const owned = [...files.keys()].filter(path => !skipped.includes(path));
  if (!dryRun) {
    mkdirSync(join(folder, "components"), {recursive: true});
    const next = Object.fromEntries(owned.map(path => [path, hash(Buffer.from(files.get(path)))]));
    const changing = owned.filter(path => current(path) !== next[path]);
    if (changing.length || removed.length) {
      // 바꾸는 동안의 기록: 지금 파일의 해시(이 도구 것일 때)와 새 해시를 함께 둔다
      const during = {
        ...Object.fromEntries(Object.keys(record).filter(ours).map(path => [path, current(path)])),
        ...next
      };
      for (const path of changing)
        if (ours(path)) during[path] = [current(path), next[path]];
      writeRecord(folder, during, replace);
      for (const path of changing)
        replace(join(folder, path), Buffer.from(files.get(path)));
      for (const path of removed)
        rmSync(join(folder, path), {force: true});
    }
    writeRecord(folder, next, replace);
  }
  return {root: projectRootPath, out: folder, written: owned, skipped, removed, warnings, dryRun};
}
