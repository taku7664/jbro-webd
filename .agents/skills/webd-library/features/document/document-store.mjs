// 문서를 펼친 작업 폴더(<폴더>/<ID>/)의 저장·버전·복구. CLI나 HTTP를 불러오지 않는다.
import {readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, mkdtempSync, rmSync} from "node:fs";
import {extname, join} from "node:path";
import {tmpdir} from "node:os";
import {isDeepStrictEqual} from "node:util";

import {guidelines, currentGuidelines} from "../guidelines/guidelines.mjs";
import {
  bindOnSave,
  comments,
  deletedAnchorsOnSave,
  versions,
  revision,
  withPreset,
  writeAtomic
} from "../comments/review.mjs";
import {localIso} from "../../ui/version-time.mjs";
import {usage} from "../../scripts/cli-common.mjs";

export const CATEGORIES =
    ["hero", "nav", "button", "form", "table", "chart", "card", "list", "section", "footer", "feedback", "other"];
export const KINDS = ["component", "screen", "pattern", "token", "effect"];

export {localIso};

const escapeHtml = text =>
    String(text).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;"})[c]);

export function slugify(name) {
  // 한글 음절은 남긴다. NFKD는 한글을 자모로 쪼개므로 NFC로 맞춘다.
  const s = name.normalize("NFC").toLowerCase().replace(/[^a-z0-9가-힣]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return s || "component";
}

function uniqueId(lib, base) {
  let id = base, n = 2;
  while (existsSync(join(lib, id)))
    id = `${base}-${n++}`;
  return id;
}

/** 조각(fragment)이면 단독으로 열리는 문서로 감싼다. */
export function ensureDocument(html, title) {
  if (/<html[\s>]/i.test(html)) return html;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
</head>
<body>
${html.trim()}
</body>
</html>
`;
}

// ---------- 원본 배경색 ----------

/**
 * 문서의 원래 페이지 배경(body, 없으면 html·:root)을 찾는다.
 * 최상위 규칙만 본다(@media 안은 건너뜀). var(--x)는 :root·html의 값으로 푼다. body의 style 속성이 가장 우선.
 * 색 하나를 찾으면 그 색, 그라디언트·이미지면 값 그대로(최대 120자), 지정이 없거나 transparent면 null.
 */
export function detectBackground(html) {
  const src = String(html).replace(/<!--[\s\S]*?-->/g, "");
  const css = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)]
                  .map((m) => m[1])
                  .join("\n")
                  .replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = topLevelRules(css);
  const vars = {};
  const pick = {body: null, html: null};
  for (const {sel, body} of rules) {
    const sels = sel.split(",").map((s) => s.trim().toLowerCase());
    const decls = declarations(body);
    if (sels.some((s) => s === ":root" || s === "html"))
      for (const [k, v] of decls)
        if (k.startsWith("--")) vars[k] = v;
    for (const [k, v] of decls) {
      if (k !== "background" && k !== "background-color") continue;
      if (sels.includes("body"))
        pick.body = v;
      else if (sels.includes("html") || sels.includes(":root"))
        pick.html = v;
    }
  }
  const inline = /<body\b[^>]*\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(src);
  if (inline)
    for (const [k, v] of declarations(inline[2] ?? inline[3]))
      if (k === "background" || k === "background-color") pick.body = v;
  let value = pick.body ?? pick.html;
  if (!value) return null;
  for (let i = 0; i < 8 && /var\(/.test(value); i++) {
    value = value.replace(
        /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g,
        (_, name, fb) => vars[name] ?? (fb ?? "").trim());
  }
  value = value.replace(/!important/i, "").trim();
  if (!value || /^(transparent|none|inherit|initial|unset|revert)$/i.test(value)) return null;
  if (!/gradient\(|url\(/i.test(value)) {
    const color = /#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/i.exec(value);
    if (color) return color[0];
    if (/^[a-z]+$/i.test(value)) return value.toLowerCase();
  }
  return value.slice(0, 120);
}

function topLevelRules(css) {
  const out = [];
  let depth = 0, start = 0, sel = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "{") {
      if (depth === 0) {
        sel = css.slice(start, i).trim();
        start = i + 1;
      }
      depth++;
    } else if (c === "}") {
      depth = Math.max(0, depth - 1);
      if (depth === 0) {
        if (!sel.startsWith("@")) out.push({sel, body: css.slice(start, i)});
        start = i + 1;
      }
    } else if (c === ";" && depth === 0)
      start = i + 1;  // @import 같은 최상위 문장
  }
  return out;
}

function declarations(body) {
  const out = [];
  for (const part of body.split(/;(?![^(]*\))/)) {
    const k = part.indexOf(":");
    if (k < 0) continue;
    out.push([part.slice(0, k).trim().toLowerCase(), part.slice(k + 1).trim()]);
  }
  return out;
}

function parseViewport(v) {
  const m = /^(\d{3,4})x(\d{2,4})$/.exec(v || "");
  if (!m) return null;
  return {width: Number(m[1]), height: Number(m[2])};
}

// 버튼 분류의 정적 경계 검사. 실제 가시성·스크립트로 바뀌는 DOM은 브라우저에서 확인한다.
const TAG_ATTRS = String.raw`(?=[\s/>])((?:[^<>"']|"[^"]*"|'[^']*')*)`;
function buttonAttributes(raw) {
  return new Map([...raw.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)].map(
      ([, name, double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare ?? ""]));
}

// 규칙: 조작 요소(버튼·링크·입력·role/tabindex로 조작되는 요소)가 문서 전체에서 정확히 하나이고,
// 그 하나가 버튼처럼 누르는 컨트롤(button, a[href], input 버튼형, role=button|link)이며 숨겨져 있지 않아야 한다.
// 글자·배지·장식 요소는 버튼 안팎 어디에 있어도 된다. 버튼을 여러 개 늘어놓은 상태 비교 화면만 막는다.
const VOID_TAGS =
    new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const isHiddenAttrs = (attrs) =>
    attrs.has("hidden") || attrs.has("inert") || attrs.get("aria-hidden")?.toLowerCase() === "true";
/** 조작 요소의 종류: "press"(버튼처럼 누르는 것), "other"(그 밖의 조작), null(조작 요소 아님) */
function controlKind(tag, attrs) {
  const role = (attrs.get("role") ?? "").toLowerCase();
  if (tag === "button") return "press";
  if (tag === "a") return attrs.has("href") ? "press" : null;
  if (tag === "input") {
    const type = (attrs.get("type") ?? "text").toLowerCase();
    if (type === "hidden") return null;
    return ["button", "submit", "reset", "image"].includes(type) ? "press" : "other";
  }
  if (["select", "textarea", "summary", "iframe"].includes(tag)) return "other";
  if (role === "button" || role === "link") return "press";
  if (/^(checkbox|radio|switch|menuitem|option|tab|slider|textbox|combobox)$/.test(role)) return "other";
  if (attrs.has("tabindex") || attrs.has("contenteditable") && attrs.get("contenteditable") !== "false") return "other";
  return null;
}
function isSingleButton(html) {
  // 속성값 속의 <button>이나 CSS·JS 예제 문자열, <template> 견본은 조작 요소로 세지 않는다.
  const source = html.replace(
      new RegExp(
          String.raw`<!--[\s\S]*?(?:-->|$)|<(script|style|title|template)${TAG_ATTRS}>[\s\S]*?</\1\s*>|</?[a-z][\w:-]*${
              TAG_ATTRS}>`,
          "gi",
          ),
      (tag, inert) => inert || tag.startsWith("<!--") ? "" : tag);
  const controls = [];
  const stack = [];  // [{ tag, hidden }] 열린 요소. 숨긴 조상 아래 컨트롤은 숨겨진 것으로 본다.
  for (const [, slash, rawName, raw] of source.matchAll(
           new RegExp(String.raw`<(/?)([a-z][\w:-]*)${TAG_ATTRS}>`, "gi"))) {
    const tag = rawName.toLowerCase();
    if (slash) {  // 닫는 태그: 짝이 되는 열린 요소까지 닫는다(짝이 없으면 무시)
      const at = stack.map((e) => e.tag).lastIndexOf(tag);
      if (at >= 0) stack.length = at;
      continue;
    }
    const attrs = buttonAttributes(raw);
    const hidden = isHiddenAttrs(attrs) || stack.some((e) => e.hidden);
    const kind = controlKind(tag, attrs);
    if (kind) controls.push({kind, hidden});
    if (!VOID_TAGS.has(tag) && !/\/\s*$/.test(raw)) stack.push({tag, hidden});
  }
  return controls.length === 1 && controls[0].kind === "press" && !controls[0].hidden;
}

// ---------- 명령 ----------

/**
 * 작업 폴더에 새로 저장하거나, o.id가 있으면 새 버전으로 저장한다(mode가 overwrite면 이전 버전을 남기지 않는다).
 * @param {string} lib @param {object} o file과 메타데이터 @returns {{meta: object, updated: boolean, dir: string}}
 */
export function save(lib, o) {
  if (o.id && existsSync(join(lib, o.id, "meta.json"))) {
    return withPreset(lib, o.id, () => saveContent(lib, o), finishPendingSave);
  }
  return saveContent(lib, o);
}

export function reviewAction(lib, id, group, action, options = {}) {
  return withPreset(lib, id, dir => {
    if (group === "guidelines") return guidelines(dir, action, options);
    if (group === "versions") return versions(dir, action, options.version);
    return comments(dir, action, options, (html, mode) => {
      if (!/<html[\s>]/i.test(html)) throw usage("완성된 HTML 문서가 필요합니다.");
      const tmp = mkdtempSync(join(tmpdir(), "webd-review-"));
      try {
        const file = join(tmp, "component.html");
        writeFileSync(file, html);
        saveContent(lib, {file, id, mode});
      } finally {
        rmSync(tmp, {recursive: true, force: true});
      }
    });
  }, finishPendingSave);
}

function finishPendingSave(dir) {
  const pending = join(dir, ".save-pending.json");
  if (!existsSync(pending)) return;
  const {baseHash, html, meta, historyFile, previousGuidelines} = JSON.parse(readFileSync(pending, "utf8"));
  const component = join(dir, "component.html");
  const previous = readFileSync(component, "utf8"), current = revision(previous);
  if (current !== baseHash && current !== revision(html)) {
    throw Object.assign(usage("보류 중인 저장과 현재 HTML이 충돌합니다."), {status: 409});
  }
  if (historyFile) {
    const path = join(dir, "history", historyFile);
    if (!existsSync(path)) writeAtomic(path, previous);
    if (previousGuidelines !== undefined) {
      const snapshots = join(dir, ".guidelines", "versions");
      mkdirSync(snapshots, {recursive: true});
      writeAtomic(join(snapshots, historyFile + ".json"), JSON.stringify(previousGuidelines));
    }
  }
  if (current !== revision(html)) writeAtomic(component, html);
  writeAtomic(join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n");
  rmSync(pending);
}

function saveContent(lib, o) {
  if (o.mode && !["new", "overwrite"].includes(o.mode)) throw usage("--mode new 또는 overwrite를 선택하세요.");
  if (!o.file) throw usage("save에는 --file이 필요합니다.");
  if (!o.name && !o.id) throw usage("save에는 --name이 필요합니다.");
  if (!existsSync(o.file)) throw usage(`파일이 없음: ${o.file}`);
  if (![".html", ".htm"].includes(extname(o.file).toLowerCase()))
    throw usage("HTML 파일(.html 또는 .htm)을 저장합니다. PNG·스프라이트 시트·JSON은 별도 산출물입니다.");
  if (o.category && !CATEGORIES.includes(o.category)) throw usage(`분류는 ${CATEGORIES.join(", ")} 중 하나입니다.`);
  if (o.kind && !KINDS.includes(o.kind)) throw usage(`종류는 ${KINDS.join(", ")} 중 하나입니다.`);
  const viewport = o.viewport ? parseViewport(o.viewport) : null;
  if (o.viewport && !viewport) throw usage("--viewport는 1200x720 형식입니다.");

  const existing = o.id && existsSync(join(lib, o.id, "meta.json")) ?
      JSON.parse(readFileSync(join(lib, o.id, "meta.json"), "utf8")) :
      null;
  const category = o.category ?? existing?.category ?? "other";
  const name = o.name || existing?.name;
  const bytes = readFileSync(o.file);
  let source;
  try {
    source = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes);
  } catch {
    throw Object.assign(usage("UTF-8 HTML만 저장합니다."), {status: 422});
  }
  if (source.includes("\0")) throw Object.assign(usage("UTF-8 HTML만 저장합니다."), {status: 422});
  let html = ensureDocument(source, name);
  if (category === "button" && !isSingleButton(html)) {
    throw Object.assign(
        usage(
            "button 분류는 조작 컨트롤 하나만 저장합니다(버튼·링크 하나). 글자·배지·장식 요소는 함께 둘 수 있지만, 버튼을 여러 개 늘어놓은 상태 비교 화면이나 입력칸이 섞인 컴포넌트는 다른 분류로 저장하세요."),
        {status: 422});
  }

  mkdirSync(lib, {recursive: true});
  const now = localIso();
  const id = existing ? existing.id : uniqueId(lib, o.id || `${now.slice(0, 10).replace(/-/g, "")}-${slugify(o.name)}`);
  const dir = join(lib, id);
  mkdirSync(dir, {recursive: true});

  let versions = existing?.versions ?? 1;
  let historyFile = null;
  const previousHtml = existing ? readFileSync(join(dir, "component.html"), "utf8") : null;
  if (existing && o.baseHash && revision(previousHtml) !== o.baseHash) {
    throw Object.assign(usage("편집을 시작한 뒤 파일이 바뀌었습니다."), {status: 409});
  }
  if (existing) html = bindOnSave(dir, previousHtml, html, o.targetMap);
  if (existing && previousHtml !== html && o.mode !== "overwrite") {
    const hist = join(dir, "history");
    mkdirSync(hist, {recursive: true});
    // 같은 초에 여러 번 저장해도 이전 버전이 덮이지 않게 이름이 겹치면 번호를 붙인다.
    const stem = existing.updatedAt.replace(/[:+]/g, "");
    const numbers = readdirSync(hist)
                        .filter(f => f.startsWith(stem + "-") && f.endsWith(".html"))
                        .map(f => Number(f.slice(stem.length + 1, -5)))
                        .filter(Number.isFinite);
    const last = Math.max(existsSync(join(hist, stem + ".html")) ? 1 : 0, ...numbers);
    historyFile = last ? `${stem}-${last + 1}.html` : `${stem}.html`;
    versions += 1;
  }

  const meta = {
    id,
    name,
    description: o.desc ?? existing?.description ?? "",
    category,
    ...((o.kind ?? existing?.kind) ? {kind: o.kind ?? existing.kind} : {}),
    tags: o.tags ? o.tags.split(",").map((t) => t.trim()).filter(Boolean) : (existing?.tags ?? []),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    versions,
    source: {
      project: o.project ?? existing?.source?.project ?? "",
      file: o.source ?? existing?.source?.file ?? "",
    },
    style: o.style ?? existing?.style ?? "",
    viewport: viewport ?? existing?.viewport ?? {width: 1200, height: 720},
    background: detectBackground(html),
    bytes: Buffer.byteLength(html),
    ...(existing?.importedFrom ? {importedFrom: existing.importedFrom} : {}),
  };
  if (!existing || previousHtml !== html) {
    meta.savedGuidelines = {key: currentGuidelines(dir), htmlHash: revision(html)};
  } else if (existing.savedGuidelines)
    meta.savedGuidelines = existing.savedGuidelines;
  if (existing) {
    const removed = deletedAnchorsOnSave(dir, previousHtml, html, o.targetMap, existing.deletedReviewAnchors);
    if (removed.length) meta.deletedReviewAnchors = removed;
    if (previousHtml === html && isDeepStrictEqual(existing, {...meta, updatedAt: existing.updatedAt})) {
      return {meta: existing, updated: true, dir};
    }
    const baseHash = revision(previousHtml);
    writeAtomic(
        join(dir, ".save-pending.json"),
        JSON.stringify({baseHash, html, meta, historyFile, previousGuidelines: existing.savedGuidelines ?? null}));
    finishPendingSave(dir);
    return {meta, updated: true, dir};
  }
  writeAtomic(join(dir, "component.html"), html);
  writeAtomic(join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n");
  return {meta, updated: Boolean(existing), dir};
}
