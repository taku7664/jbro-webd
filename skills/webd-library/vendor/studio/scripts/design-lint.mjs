// design-lint.mjs — 공용 디자인 시스템(ui/kit/DESIGN.md) 규칙을 CSS와 화면 코드(.mjs·.html)에서 검사한다.
// 각 플러그인과 공용 UI의 허용 위반 수는 0개다. --root는 Git 추적 파일, 직접 지정은 새 파일도 검사한다.
//
//   node design-lint.mjs <파일·폴더…> [--kit] [--json]
//   node design-lint.mjs --root <플러그인 폴더> --baseline <json> [--update] [--json]
// 종료 코드: 0 통과 · 1 사용 오류 · 2 위반 있음
import {readFileSync, writeFileSync, existsSync, statSync, readdirSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {join, relative, resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";
import {splitTop} from "./css-text.mjs";

/** 토큰을 정의하는 파일. 여기서는 사용자 정의 속성(--x)에 색·그림자 값을 적어도 된다. */
const SCALE = /^--(?:space|text|leading|weight|tracking|radius|size|icon|shadow|z|duration|delay|ease)-/;
const TOKEN_FILES = new Set(["theme.css", "ui-themes.css"]);
const tokens = new Set([...TOKEN_FILES].flatMap(
    name => [...readFileSync(new URL("../ui/kit/" + name, import.meta.url), "utf8").matchAll(/(--[\w-]+)\s*:/g)].map(
        m => m[1])));

export const RULES = {
  "unknown-scale": "공용 단계 토큰의 철자와 DESIGN.md 3절을 확인한다",
  "scale-override": "도구에서 공용 단계 토큰을 다시 정의하지 않는다",
  "inline-appearance": "JS에서 모양 값을 직접 쓰지 않고 공용 클래스와 토큰을 쓴다",
  "kit-override": "도구에서 !important로 공용 컨트롤의 모양을 덮지 않는다",
  "color-literal": "색은 토큰(var(--…))만 쓴다. #hex·rgb()·hsl()·white·black 금지",
  "font-size": "글자 크기는 var(--text-*)만 쓴다",
  "font-weight": "굵기는 var(--weight-*) 또는 400·600·700만 쓴다",
  "line-height": "줄 간격은 var(--leading-*) 또는 0·1·normal만 쓴다",
  "letter-spacing": "자간은 var(--tracking-*) 또는 0·normal만 쓴다",
  "radius": "모서리는 var(--radius-*)만 쓴다(0은 허용)",
  "shadow": "그림자는 var(--shadow-*)만 쓴다(색이 토큰인 inset 표시선은 허용)",
  "z-index": "z-index는 var(--z-*) 또는 컴포넌트 안 -1~3만 쓴다",
  "duration": "움직임 시간은 var(--duration-*)·var(--delay-*)만 쓴다",
  "easing": "가속 곡선은 var(--ease-*) 또는 linear만 쓴다",
  "spacing": "padding·margin·gap은 var(--space-*)만 쓴다(0·1px·auto·%는 허용)",
  "outline-none": "도구 CSS에서 포커스 표시를 끄지 않는다(공용 :focus-visible을 쓴다)",
  "reimplemented-control":
      "도구 CSS에서 테두리·모서리·배경·포인터 커서를 함께 정해 컨트롤을 다시 그리지 않는다(공용 컴포넌트를 쓴다)",
  "specificity-hack": "도구 CSS에서 :root body로 공용 규칙을 이기려 하지 않는다(공용을 고친다)",
  "disabled-opacity": "비활성은 투명도가 아니라 var(--disabled) 색으로 보인다",
  "motion-unguarded": "시간이 있는 transition·animation은 @media (prefers-reduced-motion: no-preference) 안에만 둔다",
  "formal-copy": "화면 문구는 해요체로 쓴다(…니다·…십시오·되었 금지)",
  "cancel-label": "대화상자의 물러나는 버튼은 '닫기'다('취소' 금지)",
  "browser-dialog": "브라우저 confirm()·alert()·prompt() 대신 kit feedback.mjs를 쓴다",
  "glyph-icon": "✕·✓·⚠ 같은 글자 기호나 이모지 대신 kit 아이콘(icon())을 쓴다",
  "control-size":
      "도구 CSS에서 아이콘 버튼의 크기, 입력칸·선택 상자의 높이를 적지 않는다(공용 크기 클래스와 --control-size를 쓴다)",
  "icon-size": "아이콘 크기는 var(--icon-*)만 쓴다. 버튼 안 아이콘은 버튼 규격이 정한다",
};

const stripVars = (v) => {
  let out = v;
  let prev;
  do {
    prev = out;
    out = out.replace(/var\(--[\w-]+(?:\s*,[^()]*(?:\([^()]*\))*[^()]*)?\)/g, " ");
  } while (out !== prev);
  return out;
};
/** 선택자 하나의 마지막 단위(규칙이 꾸미는 요소). :not()·:has() 안은 대상이 아니다. */
const lastUnit = (s) =>
    s.replace(/:(?:not|has)\((?:[^()]|\([^()]*\))*\)/g, "").trim().split(/\s*[>+~]\s*|\s+(?![^()]*\))/).at(-1) || "";
/** :is()·:where()를 고를 수 있는 대상마다 풀어 쓴다. `.bar :is(input, select)` → input, select. 태그는 앞에 둔다. */
const expandIs = (unit) => {
  const m = /:(?:is|where|matches)\(((?:[^()]|\([^()]*\))*)\)/.exec(unit);
  if (!m) return [unit];
  const pre = unit.slice(0, m.index), post = unit.slice(m.index + m[0].length);
  return splitTop(m[1]).flatMap((arg) => {
    const one = lastUnit(arg);
    return expandIs(/^[a-z]/i.test(one) && !/^[a-z]/i.test(pre) ? one + pre + post : pre + one + post);
  });
};
/** 선택자 목록에서 규칙이 실제로 꾸미는 요소만 뽑는다. ::-webkit-slider-thumb 같은 가상 요소는 컨트롤 상자가 아니다. */
const subjects = (head) =>
    splitTop(head).flatMap((s) => expandIs(lastUnit(s))).map((last) => (last.includes("::") ? "" : last));
const ICON_BUTTON = /\.ui-icon-button(?![\w-])/;
// 한 줄 입력칸: 공용 클래스든 태그든 같다. 체크·라디오·슬라이더·색·파일은 입력칸이 아니다.
// 여러 줄 입력(textarea)과 목록형 선택 상자(select[multiple]·select[size])는 공용도 높이를 정하지 않으므로 도구가 정한다.
// input의 size는 글자 폭일 뿐이라 한 줄 입력칸 그대로다.
const MULTI_LINE = /^textarea(?![\w-])|^(?=select(?![\w-])|\S*\.ui-select(?![\w-]))\S*\[(?:multiple|size)\b/;
const FIELD =
    /\.ui-(?:input|select|input-group)(?![\w-])|^(?:input(?![\w-])(?!\S*\[type=["']?(?:checkbox|radio|range|color|file|hidden)\b)|select(?![\w-]))/;
const HAS_LENGTH = /(^|[^\w.-])\d*\.?\d+(px|rem|em)\b/;
const COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(?:white|black)\b/i;
const LENGTH = /(^|[^\w.-])(-?\d*\.?\d+)(px|rem|em)\b/g;

/** CSS 한 파일의 위반 목록: [{rule, line, text}] */
export function lintCss(css, {file = "", kit = false} = {}) {
  const tokenFile = kit && TOKEN_FILES.has(file.split(/[\\/]/).pop());
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  const stack = [];   // 열린 블록의 머리말
  const blocks = [];  // 열린 블록마다 정한 속성 { 속성: 값 }
  let start = 0;
  let line = 1;
  let startLine = 1;
  const report = (rule, at, snippet) => out.push({rule, line: at, text: snippet.trim().slice(0, 120)});
  const decl = (raw, at) => {
    const i = raw.indexOf(":");
    if (i < 0) return;
    const prop = raw.slice(0, i).trim().toLowerCase();
    const value = raw.slice(i + 1).replace(/!important\s*$/i, "").trim();
    if (!prop || /[\s{}]/.test(prop)) return;
    const inForced = stack.some((s) => /forced-colors\s*:\s*active/.test(s));
    const inKeyframes = stack.some((s) => s.startsWith("@keyframes"));
    const custom = prop.startsWith("--");
    if (blocks.length) blocks[blocks.length - 1][prop] = value;
    if (!kit && custom && SCALE.test(prop)) report("scale-override", at, raw);
    for (const [, name] of value.matchAll(/var\(\s*(--[\w-]+)/g))
      if (SCALE.test(name) && !tokens.has(name)) report("unknown-scale", at, name);
    if (!kit && /\.ui-[\w-]+/.test(stack.at(-1) ?? "") && /!important\s*$/i.test(raw) &&
        /^(?:background|border|color|font|padding|margin|gap|box-shadow|outline|opacity)(?:-|$)/.test(prop))
      report("kit-override", at, raw);
    if (custom && tokenFile) return;
    const bare = stripVars(value);
    if (!kit) {
      const head = stack.at(-1) ?? "";
      const subj = subjects(head);
      if ((/^(min-|max-)?(width|height|inline-size|block-size)$|^aspect-ratio$/.test(prop) &&
           subj.some((s) => ICON_BUTTON.test(s))) ||
          (/^(min-|max-)?(height|block-size)$/.test(prop) && subj.some((s) => FIELD.test(s) && !MULTI_LINE.test(s)) &&
           !(prop === "min-height" && value === "var(--size-touch)")))
        report("control-size", at, raw);
      const iconBox = /\.ic(?![\w-])/.test(head) && subj.some((s) => /^svg\b|\.ic(?![\w-])/.test(s));
      if ((prop === "--ui-icon-size" || (iconBox && /^(width|height|inline-size|block-size)$/.test(prop))) &&
          HAS_LENGTH.test(bare))
        report("icon-size", at, raw);
    }
    if (!inForced && COLOR.test(bare)) report("color-literal", at, raw);
    if (custom) return;
    if (prop === "font-size" && !/^(inherit|100%)$/.test(value) && bare.trim() !== "") report("font-size", at, raw);
    if (prop === "font" && value !== "inherit") {
      if (/\d(px|rem|em)\b/.test(bare)) report("font-size", at, raw);
      if (/^\s*(100|200|300|500|650|800|900)\b/.test(bare)) report("font-weight", at, raw);
    }
    if (prop === "line-height" && !/^(0|1|normal|inherit)$/.test(value) && bare.trim() !== "")
      report("line-height", at, raw);
    if (prop === "font") {
      const lh = /\/\s*([^\s]+)/.exec(value);
      if (lh && !/^(var\(--leading-[\w-]+\)|0|1|normal)$/.test(lh[1])) report("line-height", at, raw);
    }
    if (prop === "letter-spacing" && !/^(0|normal|inherit)$/.test(value) && bare.trim() !== "")
      report("letter-spacing", at, raw);
    if (prop === "font-weight" && !/^(400|600|700|normal|bold|inherit)$/.test(value) && bare.trim() !== "")
      report("font-weight", at, raw);
    if (/^border(-[\w]+)*-radius$/.test(prop) && /(\d*\.?\d+)(px|rem|em|%)/.test(bare.replace(/\b0(px)?\b/g, "")))
      report("radius", at, raw);
    if (prop === "box-shadow" && value !== "none" && bare.trim() !== "") {
      const parts = splitTop(value);
      if (parts.some((p) => !/\binset\b/.test(p) && stripVars(p).trim() !== "")) report("shadow", at, raw);
    }
    if (prop === "z-index" && !/^(auto|-1|0|1|2|3)$/.test(value) && bare.trim() !== "") report("z-index", at, raw);
    if (/^(transition|animation)(-duration|-delay)?$/.test(prop) && !inKeyframes) {
      if (/(^|[^\w.-])(\d*\.?\d*[1-9]\d*|\d*\.\d+)m?s\b/.test(bare)) report("duration", at, raw);
    }
    if (/^(transition|animation)(-timing-function)?$/.test(prop) &&
        /cubic-bezier\(|steps\(|\bease(-in|-out|-in-out)?\b/.test(bare))
      report("easing", at, raw);
    if (/^(padding|margin)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$|^(row-|column-)?gap$/.test(prop)) {
      for (const m of bare.matchAll(LENGTH))
        if (!(m[3] === "px" && Math.abs(+m[2]) === 1) && +m[2] !== 0) {
          report("spacing", at, raw);
          break;
        }
    }
    if (!kit && prop === "outline" && /^(none|0)\b/.test(value)) report("outline-none", at, raw);
    const head = (stack[stack.length - 1] || "").replace(/:not\((?:[^()]|\([^()]*\))*\)/g, "");
    if (prop === "opacity" && /:disabled|\[disabled\]|\[aria-disabled/.test(head)) report("disabled-opacity", at, raw);
    // 시간이 있는 움직임(토큰 또는 0이 아닌 값)만 본다. 0s 전환(지연 뒤 바로 보이기)은 움직임이 아니다.
    if (/^(transition|animation)(-duration)?$/.test(prop) && !inKeyframes &&
        !stack.some((s) => /prefers-reduced-motion\s*:\s*no-preference/.test(s)) &&
        /var\(--duration-|(^|[^\w.-])(\d*\.?\d*[1-9]\d*|\d*\.\d+)m?s\b/.test(value))
      report("motion-unguarded", at, raw);
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\n") line++;
    if (ch === "{") {
      const head = text.slice(start, i).trim();
      if (!kit && /^:root\s+body\b/.test(head.split(",").map((s) => s.trim()).find((s) => s.startsWith(":root")) || ""))
        report("specificity-hack", startLine, head);
      stack.push(head);
      blocks.push({"@line": startLine});
      start = i + 1;
      startLine = line;
    } else if (ch === ";" || ch === "}") {
      const piece = text.slice(start, i);
      if (piece.includes(":") && stack.length)
        decl(piece, startLine + (piece.slice(0, piece.search(/\S|$/)).match(/\n/g) || []).length);
      if (ch === "}") {
        const b = blocks.pop() || {};
        const head = stack.pop() || "";
        const has = (re) => Object.keys(b).some((k) => re.test(k));
        if (!kit && /\bpointer\b/.test(b.cursor || "") && has(/^border(-[\w]+)*-radius$/) &&
            has(/^background(-color)?$/) && has(/^border(-color)?$/))
          report("reimplemented-control", b["@line"], head);
      }
      start = i + 1;
      startLine = line;
    }
  }
  return out;
}

/** 주석을 같은 길이의 빈칸으로 지운다(줄 번호 유지). "http://"처럼 글자 바로 뒤의 //는 주석으로 보지 않는다. */
function blankComments(src) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return src.replace(/<!--[\s\S]*?-->/g, blank)
      .replace(/(^|[\s;{}(),])(\/\*[\s\S]*?\*\/)/g, (m, pre, c) => pre + blank(c))
      .replace(/(^|[\s;{}(),])(\/\/[^\n]*)/g, (m, pre, c) => pre + blank(c));
}
const STRING = /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
const FORMAL = /[가-힣](?:습니다|니다)(?![가-힣])|십시오|되었/;
const GLYPH = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B55}]/u;

/** 화면 코드(.mjs·.html) 한 파일의 위반 목록: [{rule, line, text}]. 문구 규칙은 문자열과 HTML 글자만 본다. */
export function lintUi(source, {file = ""} = {}) {
  const html = /\.html?$/i.test(file);
  const text = blankComments(source);
  const out = [];
  // 파일 안에서 같은 이름의 함수·변수·인자를 정의했으면 브라우저 창이 아니다.
  const own = new Set([
    ...text.matchAll(
        /(?:function\s+|(?:const|let|var)\s+)(confirm|alert|prompt)\b|[(,]\s*(confirm|alert|prompt)\s*(?=[,)=])/g)
  ].map((m) => m[1] || m[2]));
  text.split("\n").forEach((line, i) => {
    const report = (rule, snippet) => out.push({rule, line: i + 1, text: snippet.trim().slice(0, 120)});
    const style =
        /\.style\.(color|background(?:Color)?|fontSize|fontWeight|padding|margin|gap|borderRadius|boxShadow)\s*=\s*(["'`])([^"'`]+)\2/g;
    for (const m of line.matchAll(style)) {
      const prop = m[1].replace(/[A-Z]/g, c => "-" + c.toLowerCase());
      if (lintCss(".node{" + prop + ":" + m[3] + "}").length) report("inline-appearance", m[0]);
    }
    const pieces = [...line.matchAll(STRING)].map((m) => m[2]);
    for (const m of line.matchAll(/>([^<>]+)</g))
      pieces.push(m[1]);
    if (html && !/[<>]/.test(line)) pieces.push(line);
    const formal = pieces.find((p) => FORMAL.test(p));
    if (formal) report("formal-copy", formal);
    if (pieces.some((p) => /^\s*취소\s*$/.test(p))) report("cancel-label", line);
    const glyph = pieces.find((p) => GLYPH.test(p));
    if (glyph) report("glyph-icon", glyph);
    const code = line.replace(STRING, (m, q) => q + " ".repeat(m.length - 2) + q);
    for (const m of code.matchAll(/\biconSvg\([^,()]+,\s*(\d+)\s*\)/g))
      if (![12, 16, 20].includes(Number(m[1]))) report("icon-size", m[0]);
    for (const m of code.matchAll(/(^|[^\w.$])(?:window\.)?(confirm|alert|prompt)\s*\(/g))
      if (m[0].includes("window.") || !own.has(m[2])) {
        report("browser-dialog", line);
        break;
      }
  });
  return out;
}

/** 화면 코드로 보는 파일: editor/·ui/ 폴더 안의 .mjs·.html과 그 밖의 .html(테스트·vendor·docs 제외). extra는 더 넣을 경로(앞부분 일치). */
export function uiFiles(root, extra = []) {
  const git = spawnSync(
      "git", ["-c", "core.quotePath=false", "ls-files", "--", "*.mjs", "*.html"], {cwd: root, encoding: "utf8"});
  if (git.status !== 0) throw new Error("Git 화면 파일 목록을 읽을 수 없어요. 저장소에서 --root를 실행하세요.");
  return git.stdout.trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .filter((f) => !/(^|\/)(tests?|vendor|node_modules|docs)\//.test(f))
      .filter((f) => /(^|\/)(editor|ui)\//.test(f) || f.endsWith(".html") || extra.some((e) => f.startsWith(e)))
      .map((f) => join(root, f));
}

const count = (violations) => violations.reduce((acc, v) => ((acc[v.rule] = (acc[v.rule] || 0) + 1), acc), {});

/** 폴더 안 Git에 있는 CSS 파일(테스트는 Git 파일만 읽는다). Git이 없으면 폴더를 훑는다. */
export function cssFiles(root) {
  const git =
      spawnSync("git", ["-c", "core.quotePath=false", "ls-files", "--", "*.css"], {cwd: root, encoding: "utf8"});
  if (git.status === 0) return git.stdout.trim().split(/\r?\n/).filter(Boolean).map((f) => join(root, f));
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, {withFileTypes: true})) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = join(d, e.name);
      if (e.isDirectory())
        walk(p);
      else if (e.name.endsWith(".css"))
        out.push(p);
    }
  };
  walk(root);
  return out;
}

/** 플러그인 폴더의 CSS와 화면 코드를 검사해 파일별·규칙별 개수를 돌려준다. kitPaths 안의 CSS는 공용 규칙(kit)으로 본다. uiPaths는 화면 코드로 더 볼 경로. */
export function lintRoot(root, {kitPaths = ["ui/kit/"], uiPaths = []} = {}) {
  uiPaths = [...uiPaths];
  const result = {};
  const put = (file, lint) => {
    const rel = relative(root, file).split(sep).join("/");
    const v = lint(readFileSync(file, "utf8"), rel);
    result[rel] = {counts: count(v), violations: v};
  };
  for (const file of cssFiles(root))
    put(file, (src, rel) => lintCss(src, {file: rel, kit: kitPaths.some((k) => rel.startsWith(k))}));
  for (const file of uiFiles(root, uiPaths))
    put(file, (src, rel) => lintUi(src, {file: rel}));
  return result;
}

/** 기준 파일과 비교. 늘어난 곳(over)과 줄어든 곳(under)을 돌려준다. */
export function compareBaseline(result, baseline) {
  const over = [];
  const under = [];
  const files = new Set([...Object.keys(result), ...Object.keys(baseline)]);
  for (const f of files) {
    const now = result[f]?.counts || {};
    const was = baseline[f] || {};
    for (const rule of new Set([...Object.keys(now), ...Object.keys(was)])) {
      const a = now[rule] || 0;
      const b = was[rule] || 0;
      if (a > b)
        over.push({
          file: f,
          rule,
          now: a,
          baseline: b,
          violations: (result[f]?.violations || []).filter((v) => v.rule === rule)
        });
      if (a < b) under.push({file: f, rule, now: a, baseline: b});
    }
  }
  return {over, under};
}

export const baselineOf = (result) => Object.fromEntries(
    Object.entries(result)
        .filter(([, r]) => Object.keys(r.counts).length)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([f, r]) => [f, Object.fromEntries(Object.entries(r.counts).sort(([a], [b]) => a.localeCompare(b)))]));

function main(argv) {
  const json = argv.includes("--json");
  const flag = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : null;
  };
  const fail = (msg, code) => {
    if (json)
      console.error(JSON.stringify({error: msg, code}));
    else
      console.error(msg);
    return code;
  };
  const rootArg = flag("--root");
  if (rootArg) {
    const root = resolve(rootArg);
    if (!existsSync(root)) return fail(`폴더가 없습니다: ${root}`, 1);
    if (!statSync(root).isDirectory()) return fail("플러그인 폴더를 지정하세요.", 1);
    let result;
    try {
      result = lintRoot(root, {kitPaths: flag("--kit-paths")?.split(",").filter(Boolean)});
    } catch (error) {
      return fail(error.message, 2);
    }
    if (!Object.keys(result).length) return fail("검사한 파일이 없어요.", 3);
    const basePath = flag("--baseline");
    if (argv.includes("--update")) {
      if (!basePath) return fail("--update에는 --baseline이 필요합니다", 1);
      writeFileSync(basePath, JSON.stringify(baselineOf(result), null, 2) + "\n");
      if (json)
        console.log(JSON.stringify({updated: basePath}));
      else
        console.log(`기준 갱신: ${basePath}`);
      return 0;
    }
    const baseline = basePath && existsSync(basePath) ? JSON.parse(readFileSync(basePath, "utf8")) : {};
    const {over, under} = compareBaseline(result, baseline);
    if (json)
      console.log(JSON.stringify({checked: Object.keys(result).length, files: baselineOf(result), over, under}));
    else {
      for (const o of over)
        for (const v of o.violations)
          console.log(`${o.file}:${v.line} [${o.rule}] ${v.text}`);
      for (const u of under)
        console.log(`줄었음 ${u.file} [${u.rule}] ${u.baseline} → ${u.now} (--update로 기준을 낮추세요)`);
      const total = Object.values(result).reduce((n, r) => n + r.violations.length, 0);
      console.log(`위반 ${total}개, 기준 초과 ${over.length}건, 기준보다 줄어듦 ${under.length}건`);
    }
    return over.length ? 2 : 0;
  }
  const paths =
      argv.filter((a, i) => !a.startsWith("--") && !["--root", "--baseline", "--kit-paths"].includes(argv[i - 1]));
  if (!paths.length) return fail("검사할 파일이나 폴더를 주세요. 예: node design-lint.mjs ui/kit --kit", 1);
  const kit = argv.includes("--kit");
  const all = [];
  for (const p of paths) {
    if (!existsSync(p)) return fail(`없는 경로: ${p}`, 3);
    const files = statSync(p).isDirectory() ?
        readdirSync(p, {recursive: true, withFileTypes: true})
            .filter(e => e.isFile() && /\.(?:css|mjs|html)$/i.test(e.name))
            .map(e => resolve(e.parentPath, e.name))
            .filter(f => !/(^|[\\/])(?:vendor|tests?|node_modules|docs|\.git)[\\/]/.test(relative(p, f))) :
        [resolve(p)];
    if (!files.length) return fail("검사한 파일이 없어요.", 3);
    for (const f of files) {
      if (!/\.(?:css|mjs|html)$/i.test(f)) return fail("CSS, MJS, HTML 파일을 지정하세요.", 1);
      const lint = /\.css$/i.test(f) ? lintCss : lintUi;
      for (const v of lint(readFileSync(f, "utf8"), {file: f, kit}))
        all.push({file: relative(process.cwd(), f).split(sep).join("/"), ...v});
    }
  }
  if (json)
    console.log(JSON.stringify({violations: all}));
  else {
    for (const v of all)
      console.log(`${v.file}:${v.line} [${v.rule}] ${v.text}`);
    console.log(`위반 ${all.length}개`);
  }
  return all.length ? 2 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
