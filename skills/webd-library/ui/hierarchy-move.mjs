// hierarchy-move.mjs — 계층에서 끌어 요소의 순서와 부모를 바꾼다. 끄는 조작은 kit tree-drag.mjs, 연결은 hierarchy-tree.mjs가 한다.

import {appendChildTidy, insertAfter, insertBefore, insertFirst, removeTidy} from "./tidy-dom.mjs";

// 안에 아무것도 넣을 수 없는 태그
const VOID_TAGS = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));

/** @param {object} view 편집기 상태와 구조 변경 함수 @returns {{dragGroup: function, canMoveTo: function, moveTo: function}} */
export function createHierarchyMove(view) {
  const {S, modelAt, pathOf, mutate, flash, label, selectedElements, treeExpansion} = view;
  /** 계층에서 node를 끌 때 함께 옮길 요소들. 고른 것 중 하나를 끌면 고른 것을 모두 옮긴다. */
  function dragGroup(node) {
    if (!node || node === view.doc.body) return [];
    if (!S.struct.ok) {
      flash(S.struct.reason);
      return [];
    }
    const selected = selectedElements().filter(other => other !== view.doc.body);
    const nodes = selected.includes(node) ? selected : [node];
    return nodes.filter(node => !nodes.some(other => other !== node && other.contains(node)))
        .sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  }
  const isChildPlace = place => place === "inside" || place === "first";
  /** 놓을 자리를 표시할지. HTML 규칙에 맞는지는 놓을 때 moveTo가 다시 본다. */
  function canMoveTo(nodes, target, place) {
    if (!target || !nodes.every(node => node.isConnected)) return false;
    if (isChildPlace(place) ? VOID_TAGS.has(target.localName) : target === view.doc.body || nodes.includes(target))
      return false;
    return !nodes.some(node => node.contains(isChildPlace(place) ? target : target.parentElement));
  }
  /** 이미 그 자리인지. 옮기면 요소 순서는 그대로인데 사이의 글자만 자리를 바꾸게 된다. */
  function isInPlace(nodes, target, place) {
    const parent = isChildPlace(place) ? target : target.parentElement, now = [...parent.children];
    const rest = now.filter(node => !nodes.includes(node));
    const at = {first: 0, inside: rest.length, before: rest.indexOf(target), after: rest.indexOf(target) + 1}[place];
    const next = rest.toSpliced(at, 0, ...nodes);
    return next.length === now.length && next.every((node, index) => node === now[index]);
  }
  /** 저장한 글자를 다시 읽어도 같은 구조인지. <p> 안의 <div>처럼 브라우저가 밖으로 빼는 자리와 SVG 밖의 도형을 거른다. */
  function survivesParsing() {
    const {body, compatMode} = S.model;
    const tags = root => [...root.querySelectorAll("*")].map(node => node.namespaceURI + node.localName).join();
    const doctype = compatMode === "CSS1Compat" ? "<!doctype html>" : "";
    const parsed = new DOMParser().parseFromString(`${doctype}<body>${body.innerHTML}</body>`, "text/html").body;
    return parsed.innerHTML.trim() === body.innerHTML.trim() && tags(parsed) === tags(body);
  }
  /** 요소들을 target의 앞·뒤(before·after)나 첫·마지막 자식(first·inside)으로 옮긴다. CSS는 바꾸지 않는다. */
  function moveTo(nodes, target, place) {
    if (!canMoveTo(nodes, target, place) || isInPlace(nodes, target, place)) return false;
    const names = nodes.map(label).join(", "), primary = nodes.indexOf(S.selected);
    return mutate("element-move", () => {
      const models = nodes.map(node => modelAt(pathOf(node))), ref = modelAt(pathOf(target));
      if (models.some(node => node.matches("style") || node.querySelector("style"))) {
        flash("<style>이 들어 있는 요소는 옮길 수 없어요.");
        return false;
      }
      const before = S.model.body.innerHTML, wasSound = survivesParsing();
      const opened = [...treeExpansion].map(([path, open]) => [modelAt(path.split(".").map(Number)), open]);
      // 옮길 요소가 기준 요소 곁에 있어도 자리가 흔들리지 않게 표시를 먼저 꽂는다.
      const mark = S.model.createElement("i");
      ({before: insertBefore, after: insertAfter, first: insertFirst, inside: appendChildTidy})[place](ref, mark);
      for (const node of models) {
        removeTidy(node);
        insertBefore(mark, node);
      }
      // 표시 앞의 공백은 insertBefore가 넣은 것이라 남기지 않는다.
      const pad = mark.previousSibling;
      mark.remove();
      if (!models.includes(pad)) pad.remove();
      if (wasSound && !survivesParsing()) {
        S.model.body.innerHTML = before;
        flash(`${names}: HTML 규칙 때문에 이 자리에는 넣을 수 없어요.`);
        return false;
      }
      // 펼침 상태는 경로로 기억하므로 자리가 바뀐 요소를 따라가게 다시 적는다.
      treeExpansion.clear();
      for (const [node, open] of opened)
        if (node?.isConnected) treeExpansion.set(pathOf(node).join("."), open);
      const selected = models[primary] ?? models.at(-1);
      return {select: selected, others: models.filter(node => node !== selected)};
    }, {label: names});
  }
  return {dragGroup, canMoveTo, moveTo};
}
