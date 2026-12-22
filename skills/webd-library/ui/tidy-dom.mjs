// tidy-dom.mjs — 요소를 넣고 뺄 때 원문의 줄바꿈과 들여쓰기를 지킨다. 계층 명령과 계층 끌기가 함께 쓴다.

const isWs = (n) => n && n.nodeType === 3 && !n.textContent.trim();

/** ref 바로 뒤에 넣는다. */
export function insertAfter(ref, node) {
  const ws = isWs(ref.previousSibling) ? ref.previousSibling.cloneNode() : null;
  ref.parentNode.insertBefore(node, ref.nextSibling);
  if (ws) ref.parentNode.insertBefore(ws, node);
}

/** parent의 첫 자식으로 넣는다. */
export function insertFirst(parent, node) {
  const first = parent.firstElementChild;
  if (!first) return appendChildTidy(parent, node);
  insertBefore(first, node);
}

/** parent의 마지막 자식으로 넣는다. 빈 부모면 한 단 들여 쓴다. */
export function appendChildTidy(parent, node) {
  if (parent.lastElementChild) return insertAfter(parent.lastElementChild, node);
  const last = [...parent.childNodes].findLast(child => !isWs(child));
  if (last?.nodeType === Node.COMMENT_NODE) return insertAfter(last, node);
  if (last) {
    parent.append(node);
    return;
  }
  // 빈 부모: 부모의 들여쓰기 + 2칸
  const before = parent.previousSibling;
  const base = isWs(before) ? before.textContent.replace(/^[\s\S]*\n/, "") : "";
  const doc0 = parent.ownerDocument;
  parent.replaceChildren(doc0.createTextNode(`\n${base}  `), node, doc0.createTextNode(`\n${base}`));
}

/** ref 바로 앞에 넣는다. */
export function insertBefore(ref, node) {
  const ws = isWs(ref.previousSibling) ? ref.previousSibling.cloneNode() : null;
  ref.before(node);
  if (ws) ref.before(ws);
}

/** 앞쪽 들여쓰기와 함께 뺀다. 바로 뒤에 글자나 요소가 붙어 있으면 앞뒤가 붙어 버리므로 공백을 남긴다. */
export function removeTidy(node) {
  const {previousSibling: before, nextSibling: after} = node;
  const isSpaced = !after || (after.nodeType === Node.TEXT_NODE && /^\s/.test(after.data));
  if (isWs(before) && isSpaced) before.remove();
  node.remove();
}
