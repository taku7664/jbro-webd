// html-tree.mjs — HTML 글에서 요소의 위치(여는 태그·안쪽·닫는 태그)만 찾는 작은 분석기. 입출력 없는 계산만 둔다.
// 브라우저(편집기)와 Node(CLI)가 같은 계산으로 컴포넌트 인스턴스를 찾고 다시 쓰도록 DOM 없이 글자 위치로 다룬다.
// 고칠 때는 바꾼 자리만 갈아 끼우고 나머지 글자는 그대로 둔다.

const VOID = new Set(
    ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "title"]);
// 같은 요소가 다시 열리면 앞의 것이 닫히는 요소(닫는 태그 생략 가능)
const AUTO_CLOSE = {
  p: ["p"],
  li: ["li"],
  dt: ["dt", "dd"],
  dd: ["dt", "dd"],
  option: ["option"],
  tr: ["tr", "td", "th"],
  td: ["td", "th"],
  th: ["td", "th"]
};
const TOKEN = /<!--[\s\S]*?-->|<![^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ATTR = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/**
 * 요소 나무를 만든다. 닫는 태그가 빠진 요소는 부모가 닫힐 때 함께 닫는다.
 * @param {string} html
 * @returns {{children: Node[]}} Node = {tag, attrs: {name, value}[], start, openEnd, closeStart, end, children, parent}
 *   start~openEnd는 여는 태그, openEnd~closeStart는 안쪽, closeStart~end는 닫는 태그(없으면 closeStart = end)
 */
export function parseElements(html) {
  const root = {tag: "#root", children: [], start: 0, openEnd: 0, closeStart: html.length, end: html.length};
  const stack = [root];
  TOKEN.lastIndex = 0;
  for (let match; (match = TOKEN.exec(html));) {
    const [text, closing, opening, rest] = match;
    if (closing) {
      const tag = closing.toLowerCase();
      const at = stack.findLastIndex(node => node.tag === tag);
      if (at < 1) continue;
      while (stack.length > at + 1)
        close(stack.pop(), match.index, match.index);
      close(stack.pop(), match.index, match.index + text.length);
      continue;
    }
    if (!opening) continue;
    const tag = opening.toLowerCase();
    while (stack.length > 1 && AUTO_CLOSE[tag]?.includes(stack.at(-1).tag))
      close(stack.pop(), match.index, match.index);
    const parent = stack.at(-1);
    const node = {
      tag,
      attrs: parseAttrs(rest),
      start: match.index,
      openEnd: match.index + text.length,
      closeStart: match.index + text.length,
      end: match.index + text.length,
      children: [],
      parent
    };
    parent.children.push(node);
    if (VOID.has(tag) || /\/\s*$/.test(rest)) continue;
    if (RAW.has(tag)) {
      const endTag = new RegExp(`</${tag}\\s*>`, "ig");
      endTag.lastIndex = node.openEnd;
      const found = endTag.exec(html);
      node.closeStart = found ? found.index : html.length;
      node.end = found ? found.index + found[0].length : html.length;
      TOKEN.lastIndex = node.end;
      continue;
    }
    stack.push(node);
  }
  while (stack.length > 1)
    close(stack.pop(), html.length, html.length);
  return root;
}

function close(node, closeStart, end) {
  node.closeStart = closeStart;
  node.end = end;
}

/** 여는 태그 속성 글을 이름·값 목록으로. 값은 원문 그대로(엔티티를 풀지 않는다). */
export function parseAttrs(text) {
  const attrs = [];
  ATTR.lastIndex = 0;
  for (let match; (match = ATTR.exec(text));) {
    if (match[1] === "/") continue;
    attrs.push({name: match[1].toLowerCase(), value: match[2] ?? match[3] ?? match[4] ?? null});
  }
  return attrs;
}

/** 속성 값. 없으면 null. @param {{attrs: {name: string, value: string|null}[]}} node @param {string} name */
export const attrOf = (node, name) => node.attrs.find(a => a.name === name)?.value ?? (has(node, name) ? "" : null);
const has = (node, name) => node.attrs.some(a => a.name === name);

/** 깊이 우선으로 조건에 맞는 요소. descend가 거짓이면 그 요소 안은 보지 않는다. */
export function findElements(root, match, {descend = () => true} = {}) {
  const out = [];
  const walk = node => {
    for (const child of node.children) {
      if (match(child)) out.push(child);
      if (descend(child)) walk(child);
    }
  };
  walk(root);
  return out;
}

export const outerOf = (html, node) => html.slice(node.start, node.end);
export const innerOf = (html, node) => html.slice(node.openEnd, node.closeStart);

/** 속성 값을 따옴표 안에 넣을 수 있게. 원문에서 읽은 값은 이미 이 형식이다. */
export const quoteValue = value => String(value).replace(/&(?![a-zA-Z#][\w#]*;)/g, "&amp;").replace(/"/g, "&quot;");

/** 이름·값 목록으로 여는 태그를 쓴다. 값이 null이면 값 없는 속성. */
export function startTag(tag, attrs) {
  return `<${tag}${
      attrs.map(({name, value}) => (value === null ? ` ${name}` : ` ${name}="${quoteValue(value)}"`)).join("")}>`;
}

/**
 * 여러 자리를 한 번에 갈아 끼운다. 자리는 서로 겹치지 않아야 한다.
 * @param {string} html @param {{start: number, end: number, text: string}[]} edits @returns {string}
 */
export function applyEdits(html, edits) {
  let out = html;
  for (const {start, end, text} of [...edits].sort((a, b) => b.start - a.start))
    out = out.slice(0, start) + text + out.slice(end);
  return out;
}

/** <body> 요소. 없으면 나무 맨 위. */
export function bodyOf(root) {
  return findElements(root, node => node.tag === "body")[0] ?? root;
}

/** 속성 순서·따옴표·태그 안 공백을 무시하고 비교하려고 모든 여는 태그를 이름순 속성으로 다시 쓴 글 */
export function canonicalHtml(html) {
  const edits = findElements(parseElements(html), () => true).map(node => ({
                                                                    start: node.start,
                                                                    end: node.openEnd,
                                                                    text: startTag(
                                                                        node.tag,
                                                                        [...node.attrs].sort(
                                                                            (a, b) =>
                                                                                (a.name < b.name     ? -1 :
                                                                                     a.name > b.name ? 1 :
                                                                                                       0)))
                                                                  }));
  return applyEdits(html, edits);
}
