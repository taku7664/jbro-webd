// components.mjs — 문서를 넘나드는 컴포넌트(마스터·인스턴스) 계산. 입출력 없는 계산만 두고 편집기(브라우저)와 CLI가 함께 쓴다.
//
// 마스터: 프로젝트 .jwebd 문서의 본문 첫 요소에 data-webd-master="이름"을 단 것. 그 요소가 컴포넌트 모양이고
//   문서 자체 <style>이 컴포넌트 CSS다(html·body·:root 규칙은 화면 문서로 새지 않게 뺀다).
//   변형 축은 data-webd-variants="size: sm|md|lg; intent: primary|neutral"(첫 값이 기본), 인스턴스에서는
//   data-size="md"처럼 축 이름 속성으로 고른다. 글자·아이콘을 바꿔 끼울 자리는 data-webd-slot="이름".
// 인스턴스: 화면 문서의 요소에 data-webd-component="이름". 마스터가 바뀌면 구조를 마스터에서 다시 만들고
//   인스턴스가 가진 것(변형 속성, 슬롯 내용, id·style·aria-*·data-* 속성, 마스터에 없는 클래스)만 남긴다.
// 문서에는 쓰는 마스터의 CSS를 <style data-webd-components>@layer webd-components{…}</style>로 함께 저장해
//   프로젝트 밖에서 열어도 모양이 같다. 레이어라서 문서 자체 CSS가 컴포넌트 CSS를 덮을 수 있다.

import {parseCss} from "./css-model.mjs";
import {
  applyEdits,
  attrOf,
  canonicalHtml,
  bodyOf,
  findElements,
  innerOf,
  outerOf,
  parseElements,
  startTag
} from "./html-tree.mjs";

export const MASTER_ATTR = "data-webd-master";
export const INSTANCE_ATTR = "data-webd-component";
export const VARIANTS_ATTR = "data-webd-variants";
export const SLOT_ATTR = "data-webd-slot";
export const COMPONENT_BLOCK_ATTR = "data-webd-components";
export const COMPONENT_LAYER = "webd-components";
const NAME = /^[a-z][a-z0-9-]*$/;
const BLOCK = new RegExp(`<style ${COMPONENT_BLOCK_ATTR}>([\\s\\S]*?)</style>\\n?`);
const STYLE = /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi;
const PAGE_SELECTOR = /^(?:html|body|:root|\*)$/i;

/** 컴포넌트 이름으로 쓸 수 있는지(소문자·숫자·하이픈, 글자로 시작) */
export const validName = name => NAME.test(String(name ?? ""));

/**
 * "size: sm|md|lg; intent: primary|neutral" → [{axis, values}]. 잘못 쓴 축은 뺀다.
 * @param {string|null} text @returns {{axis: string, values: string[]}[]}
 */
export function parseVariants(text) {
  if (!text) return [];
  return String(text)
      .split(";")
      .map(part => {
        const [axis, list = ""] = part.split(":");
        const values = list.split("|").map(v => v.trim()).filter(v => /^[\w-]+$/.test(v));
        return {axis: axis.trim().toLowerCase(), values: [...new Set(values)]};
      })
      .filter(({axis, values}) => NAME.test(axis) && values.length);
}

/** [{axis, values}] → data-webd-variants 글 */
export const formatVariants = axes => axes.map(({axis, values}) => `${axis}: ${values.join("|")}`).join("; ");

/** 변형 축 이름에 해당하는 인스턴스 속성 */
export const variantAttr = axis => `data-${axis}`;

/** 문서 블록(토큰·컴포넌트)을 뺀 자체 <style> 본문들 */
function ownStyles(html) {
  return [...html.matchAll(STYLE)]
      .filter(([, attrs]) => !/\bdata-webd-(?:tokens|components)\b/.test(attrs))
      .map(([, , body]) => body);
}

/**
 * 화면 문서로 새면 안 되는 규칙(선택자가 모두 html·body·:root·*)을 뺀 CSS.
 * @param {string} css @returns {{css: string, dropped: string[]}}
 */
export function componentRules(css) {
  const cuts = [], dropped = [];
  for (const rule of parseCss(css).rules) {
    const selectors = rule.selector.split(",").map(s => s.trim()).filter(Boolean);
    if (!selectors.length || !selectors.every(s => PAGE_SELECTOR.test(s))) continue;
    const open = rule.bodyStart - 1;
    const before =
        Math.max(css.lastIndexOf("}", open - 1), css.lastIndexOf("{", open - 1), css.lastIndexOf(";", open - 1));
    const comment = css.lastIndexOf("*/", open - 1);
    const start = Math.max(before + 1, comment >= 0 ? comment + 2 : 0);
    cuts.push({start, end: rule.bodyEnd + 1, text: ""});
    dropped.push(rule.selector.trim());
  }
  return {css: applyEdits(css, cuts).replace(/\n{3,}/g, "\n\n").trim(), dropped};
}

/**
 * 문서가 마스터면 그 정보. 아니면 null.
 * @param {string} html 문서 원문 @param {string} [path] 문서 경로(보고용)
 * @returns {{name: string, path?: string, root: string, css: string, dropped: string[], variants: object[],
 *   slots: string[], uses: string[]}|null} root는 마스터 요소 원문, uses는 안에 든 다른 컴포넌트 이름
 */
export function readMaster(html, path) {
  const tree = parseElements(html);
  const first = bodyOf(tree).children[0];
  const name = first ? attrOf(first, MASTER_ATTR) : null;
  if (!name || !validName(name)) return null;
  const root = outerOf(html, first);
  const sub = parseElements(root);
  const {css, dropped} = componentRules(ownStyles(html).join("\n"));
  return {
    name,
    ...(path ? {path} : {}),
    root,
    css,
    dropped,
    variants: parseVariants(attrOf(first, VARIANTS_ATTR)),
    slots: findElements(sub, node => attrOf(node, SLOT_ATTR) !== null).map(node => attrOf(node, SLOT_ATTR)),
    uses: [...new Set(
        findElements(sub, node => attrOf(node, INSTANCE_ATTR) !== null).map(node => attrOf(node, INSTANCE_ATTR)))]
  };
}

// 인스턴스가 마스터와 다르게 가질 수 있는 여는 태그 속성
const ownAttr = (name, axes) => name === "id" || name === "style" || name === "title" || name.startsWith("aria-") ||
    (name.startsWith("data-") && !name.startsWith("data-webd-")) || axes.some(a => variantAttr(a.axis) === name);

/**
 * 마스터로 인스턴스 원문을 만든다.
 * @param {object} master readMaster 결과
 * @param {{attrs?: {name: string, value: string|null}[], slots?: Record<string, string>}} [own]
 *   인스턴스가 가진 여는 태그 속성과 슬롯 안쪽 HTML(없으면 마스터 것)
 * @returns {string}
 */
export function instanceHtml(master, own = {}) {
  const tree = parseElements(master.root);
  const root = tree.children[0];
  const mine = own.attrs ?? [];
  const masterClasses = (attrOf(root, "class") ?? "").split(/\s+/).filter(Boolean);
  const extraClasses =
      (mine.find(a => a.name === "class")?.value ?? "").split(/\s+/).filter(c => c && !masterClasses.includes(c));
  const attrs = root.attrs.filter(a => ![MASTER_ATTR, VARIANTS_ATTR, INSTANCE_ATTR].includes(a.name))
                    .map(a => (a.name === "class" ? {...a, value: [...masterClasses, ...extraClasses].join(" ")} : a));
  if (!attrs.some(a => a.name === "class") && extraClasses.length)
    attrs.push({name: "class", value: extraClasses.join(" ")});
  for (const a of mine)
    if (ownAttr(a.name, master.variants)) {
      const at = attrs.findIndex(b => b.name === a.name);
      if (at >= 0)
        attrs[at] = a;
      else
        attrs.push(a);
    }
  attrs.unshift({name: INSTANCE_ATTR, value: master.name});
  const edits = [{start: root.start, end: root.openEnd, text: startTag(root.tag, attrs)}];
  for (const node of findElements(
           root, n => attrOf(n, SLOT_ATTR) !== null, {descend: n => attrOf(n, SLOT_ATTR) === null})) {
    const content = own.slots?.[attrOf(node, SLOT_ATTR)];
    if (content !== undefined) edits.push({start: node.openEnd, end: node.closeStart, text: content});
  }
  return applyEdits(master.root, edits);
}

/** 인스턴스 요소가 가진 것(여는 태그 속성, 슬롯 안쪽) */
function ownOf(html, node) {
  const slots = {};
  for (const slot of findElements(
           node, n => attrOf(n, SLOT_ATTR) !== null, {descend: n => attrOf(n, SLOT_ATTR) === null}))
    slots[attrOf(slot, SLOT_ATTR)] = innerOf(html, slot);
  return {attrs: node.attrs.filter(a => a.name !== INSTANCE_ATTR), slots};
}

/**
 * 인스턴스가 마스터와 다르게 가진 것(변형 고르기는 빼고). 스타일 탭 인스턴스 머리 줄이 개수를 보이고 되돌린다.
 * @param {object} master readMaster 결과 @param {string} html 인스턴스 요소 원문
 * @returns {{kind: "attr"|"class"|"slot", name: string}[]}
 */
export function instanceOverrides(master, html) {
  const tree = parseElements(html), node = tree.children[0];
  if (!node) return [];
  const own = ownOf(html, node);
  const root = parseElements(master.root).children[0];
  const masterClasses = (attrOf(root, "class") ?? "").split(/\s+/).filter(Boolean);
  const variants = master.variants.map(({axis}) => variantAttr(axis));
  const out = [];
  for (const a of own.attrs) {
    if (a.name === "class") {
      for (const name of (a.value ?? "").split(/\s+/).filter(c => c && !masterClasses.includes(c)))
        out.push({kind: "class", name});
    } else if (ownAttr(a.name, master.variants) && !variants.includes(a.name) && attrOf(root, a.name) !== a.value)
      out.push({kind: "attr", name: a.name});
  }
  const masterSlots = ownOf(master.root, root).slots;
  for (const [name, content] of Object.entries(own.slots))
    if (canonicalHtml(content) !== canonicalHtml(masterSlots[name] ?? "")) out.push({kind: "slot", name});
  return out;
}

/**
 * 덮어쓴 것을 되돌린 인스턴스 원문. 변형 고르기는 남긴다. keepText면 슬롯 내용(덮어쓴 글자)도 남긴다.
 * @param {object} master @param {string} html 인스턴스 요소 원문 @param {{keepText?: boolean}} [options]
 */
export function resetInstance(master, html, {keepText = false} = {}) {
  const tree = parseElements(html), node = tree.children[0];
  const own = ownOf(html, node);
  const variants = master.variants.map(({axis}) => variantAttr(axis));
  return instanceHtml(
      master, {attrs: own.attrs.filter(a => variants.includes(a.name)), slots: keepText ? own.slots : {}});
}

/** 문서에서 인스턴스 요소(다른 인스턴스 안에 든 것은 빼고 바깥 것만) */
function instancesIn(html, tree = parseElements(html)) {
  return findElements(
      bodyOf(tree), node => attrOf(node, INSTANCE_ATTR) !== null,
      {descend: node => attrOf(node, INSTANCE_ATTR) === null});
}

/**
 * 문서의 인스턴스를 마스터에 맞춘다. 마스터가 없는 인스턴스는 그대로 두고 알린다.
 * @param {string} html 문서 원문 @param {Map<string, object>} masters 이름 → readMaster 결과
 * @returns {{html: string, updated: string[], missing: string[], count: number}} updated·missing은 이름(겹치면 한 번)
 */
export function syncInstances(html, masters) {
  const edits = [], updated = new Set(), missing = new Set();
  const nodes = instancesIn(html);
  for (const node of nodes) {
    const name = attrOf(node, INSTANCE_ATTR);
    const master = masters.get(name);
    if (!master) {
      missing.add(name);
      continue;
    }
    const next = instanceHtml(master, ownOf(html, node));
    if (canonicalHtml(next) !== canonicalHtml(outerOf(html, node))) {
      edits.push({start: node.start, end: node.end, text: next});
      updated.add(name);
    }
  }
  return {html: applyEdits(html, edits), updated: [...updated], missing: [...missing], count: nodes.length};
}

/**
 * 문서가 쓰는 컴포넌트 이름(마스터 안에 든 컴포넌트까지). 이름순.
 * @param {string} html @param {Map<string, object>} masters
 */
export function usedComponents(html, masters) {
  const used = new Set();
  const visit = name => {
    if (used.has(name)) return;
    used.add(name);
    for (const inner of masters.get(name)?.uses ?? [])
      visit(inner);
  };
  for (const node of findElements(bodyOf(parseElements(html)), n => attrOf(n, INSTANCE_ATTR) !== null))
    visit(attrOf(node, INSTANCE_ATTR));
  return [...used].sort();
}

/**
 * 문서에 넣을 컴포넌트 블록 안쪽 글. 마스터 문서라면 자기 자신은 빼고(자체 CSS가 이미 있다) 안에 든 것만 넣는다.
 * @param {string} html @param {Map<string, object>} masters @returns {string} 쓰는 컴포넌트가 없으면 ""
 */
export function componentCss(html, masters) {
  const self = readMaster(html)?.name;
  const parts = usedComponents(html, masters)
                    .filter(name => name !== self && masters.get(name)?.css)
                    .map(name => `/* ${name} */\n${masters.get(name).css}\n`);
  return parts.length ? `@layer ${COMPONENT_LAYER} {\n${parts.join("\n").replace(/^(?=.)/gm, "  ")}}\n` : "";
}

/** 문서에서 컴포넌트 블록을 뺀다. @returns {{html: string, css: string}} */
export function stripComponentBlock(html) {
  const match = BLOCK.exec(html);
  if (!match) return {html, css: ""};
  return {html: html.slice(0, match.index) + html.slice(match.index + match[0].length), css: match[1]};
}

/**
 * 컴포넌트 블록을 <head> 맨 앞에 넣는다(토큰 블록은 그 앞에 붙어 레이어 순서가 토큰 → 컴포넌트가 된다).
 * @param {string} html @param {string} css 블록 안쪽 글 @returns {string}
 */
export function withComponentBlock(html, css) {
  const clean = stripComponentBlock(html).html;
  if (!css) return clean;
  const block = `<style ${COMPONENT_BLOCK_ATTR}>${css}</style>\n`;
  const head = /<head(?:\s[^>]*)?>/i.exec(clean);
  if (head) return clean.slice(0, head.index + head[0].length) + block + clean.slice(head.index + head[0].length);
  const root = /<html(?:\s[^>]*)?>/i.exec(clean);
  if (root)
    return clean.slice(0, root.index + root[0].length) + `<head>${block}</head>` +
        clean.slice(root.index + root[0].length);
  return block + clean;
}

/**
 * 프로젝트 문서들의 마스터 목록과 쓰는 곳.
 * @param {{path: string, html: string}[]} docs
 * @returns {{masters: Map<string, object>, duplicates: {name: string, paths: string[]}[],
 *   usage: Map<string, {path: string, count: number}[]>}}
 */
export function componentLibrary(docs) {
  const masters = new Map(), seen = new Map();
  for (const {path, html} of docs) {
    const master = readMaster(html, path);
    if (!master) continue;
    seen.set(master.name, [...(seen.get(master.name) ?? []), path]);
    if (!masters.has(master.name)) masters.set(master.name, master);
  }
  const usage = new Map([...masters.keys()].map(name => [name, []]));
  for (const {path, html} of docs) {
    const counts = new Map();
    for (const node of findElements(bodyOf(parseElements(html)), n => attrOf(n, INSTANCE_ATTR) !== null))
      counts.set(attrOf(node, INSTANCE_ATTR), (counts.get(attrOf(node, INSTANCE_ATTR)) ?? 0) + 1);
    for (const [name, count] of counts)
      if (usage.has(name)) usage.get(name).push({path, count});
  }
  const duplicates = [...seen].filter(([, paths]) => paths.length > 1).map(([name, paths]) => ({name, paths}));
  return {masters, duplicates, usage};
}
