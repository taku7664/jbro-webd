// element-move.mjs — 고른 요소를 옮긴다. 캔버스 끌기(canvas-marquee.mjs)·방향키·정렬 버튼이 editor-app.mjs에서 부른다.
// 위치 속성을 고르고 화면 거리를 CSS 거리로 바꾸는 일까지 하고, 적는 일은 element-css.mjs가 한다.

import {boxLines, snapToBoxes, unionBox} from "/kit/snap-lines.mjs";
import {
  isAnimated,
  isLength,
  previewChanges,
  restoreStyle,
  round,
  shiftLength,
  shiftTranslate,
  toPx,
  trackElement
} from "./element-css.mjs";

const SIDES = [["left", "right", "x"], ["top", "bottom", "y"]];
const MIN_DETERMINANT = 1e-6;
const MAX_SNAP_BOXES = 500;
// 확대된 SVG처럼 한 단위가 화면에서 이보다 크면 정수로 맞추지 않고 소수 둘째 자리까지 쓴다.
export const COARSE_UNIT_PX = 2;

/**
 * 어떤 속성으로 옮길지 정한다. 일반 배치는 relative로 바꿔 제자리를 비워 두고, 다른 요소는 밀지 않는다.
 * 양쪽(left·right)이 다 있으면 크기가 변하지 않게 둘 다 옮긴다.
 */
export function readPosition(node) {
  const style = node.ownerDocument.defaultView.getComputedStyle(node);
  if (node.ownerSVGElement || style.position === "sticky")
    return {fixed: [], props: [{name: "translate", base: style.translate}]};
  const isStatic = style.position === "static", specified = node.computedStyleMap();
  const props = SIDES.flatMap(([start, end, axis]) => {
    const set = isStatic ? [] : [start, end].filter(name => isLength(specified.get(name)));
    if (set.length)
      return set.map(name => ({name, axis, sign: name === start ? 1 : -1, base: String(specified.get(name))}));
    const used = isStatic ? 0 : parseFloat(style[start]) || 0;
    return [{name: start, axis, sign: 1, base: toPx(used), isComputed: true}];
  });
  return {fixed: isStatic ? [["position", "relative"]] : [], props};
}

/** 위치 속성들을 delta(CSS 거리)만큼 옮기는 변경 목록 */
export function positionChanges(props, delta) {
  return props.map(({name, axis, sign, base, isComputed}) => {
    if (!axis) return {name, base, isChanged: true, shift: value => shiftTranslate(value, delta)};
    const distance = sign * delta[axis];
    return {name, base, isComputed, isChanged: distance !== 0, shift: value => shiftLength(value, distance)};
  });
}

/**
 * 화면에서 움직인 거리를 그 요소의 CSS 거리로 바꾸는 함수를 만든다. 1px씩 옮겨 보고 재므로
 * 부모의 transform과 SVG viewBox 배율이 걸려 있어도 커서를 따라간다. 옮겨지지 않는 요소면 null.
 * 만든 함수의 exact.x·exact.y가 참인 축(정렬선에 붙은 축)은 정수로 맞추지 않는다.
 */
export function measureAxes(item, props) {
  const at = (x, y) => {
    previewChanges(item, positionChanges(props, {x, y}));
    return item.node.getBoundingClientRect();
  };
  const origin = at(0, 0), right = at(1, 0), down = at(0, 1);
  const a = {x: right.x - origin.x, y: right.y - origin.y}, b = {x: down.x - origin.x, y: down.y - origin.y};
  const determinant = a.x * b.y - b.x * a.y;
  if (Math.abs(determinant) < MIN_DETERMINANT) return null;
  const digits = Math.sqrt(Math.abs(determinant)) > COARSE_UNIT_PX ? 2 : 0;
  return (dx, dy, exact = {}) => ({
           x: round((b.y * dx - b.x * dy) / determinant, exact.x ? 2 : digits),
           y: round((a.x * dy - a.y * dx) / determinant, exact.y ? 2 : digits)
         });
}

/** 정렬 기준: 같은 부모의 다른 요소, 조상들, 캔버스. 멀리 있는 요소까지 넣으면 선이 너무 많아 아무 데나 붙는다. */
export function snapTargets(nodes) {
  const {body, defaultView} = nodes[0].ownerDocument, found = new Set();
  for (const node of nodes) {
    for (const sibling of node.parentElement.children)
      if (!nodes.includes(sibling)) found.add(sibling);
    for (let parent = node.parentElement; parent && parent !== body.parentElement; parent = parent.parentElement)
      found.add(parent);
  }
  const boxes = [...found]
                    .slice(0, MAX_SNAP_BOXES)
                    .filter(node => node.checkVisibility({visibilityProperty: true}))
                    .map(node => node.getBoundingClientRect())
                    .filter(box => box.width && box.height);
  return [...boxes, {left: 0, top: 0, right: defaultView.innerWidth, bottom: defaultView.innerHeight}];
}

/** 고른 요소 중 다른 고른 요소 안에 든 것은 뺀다. 부모를 따라 움직이므로 또 옮기면 두 배로 간다. */
export function outermost(nodes) {
  return nodes.filter(node => !nodes.some(other => other !== node && other.contains(node)));
}

/** 시작하지 못한 조작. 이유는 시작할 때 한 번만 알린다. */
export const IDLE_SESSION = {
  update: () => [],
  commit() {},
  cancel() {}
};

/**
 * 고른 요소 옮기기. @param {object} view 편집기 상태와 저장 함수
 * @returns {{
 *   begin: function(Element[]): {update: function, commit: function, cancel: function},
 *   arrange: function(Element[], function(DOMRect[]): {x: number, y: number}[]|null): void
 * }}
 */
export function createElementMove({S, label, commitEditing, flash, writeCss}) {
  /** 옮길 준비를 한 요소들. 하나라도 옮길 수 없으면 이유를 알리고 null */
  function track(nodes) {
    if (S.editing) commitEditing();
    const items = outermost(nodes).map(trackElement);
    const refuse = reason => {
      items.forEach(restoreStyle);
      flash(reason);
      return null;
    };
    if (!S.editable) return refuse("스크립트가 <style>을 바꾸는 컴포넌트라 옮길 수 없어요.");
    for (const item of items) {
      Object.assign(item, readPosition(item.node));
      if (isAnimated(item.node, item.props.map(prop => prop.name)))
        return refuse(`${label(item.node)}: 애니메이션이 위치를 정해서 옮길 수 없어요.`);
      item.toLocal = measureAxes(item, item.props);
      if (!item.toLocal) return refuse(`${label(item.node)}: 옮길 수 없는 요소예요.`);
    }
    for (const item of items)
      place(item, 0, 0);
    return items;
  }
  function place(item, x, y, exact) {
    item.delta = item.toLocal(x, y, exact);
    item.changes = positionChanges(item.props, item.delta);
    previewChanges(item, item.changes);
  }
  /** 움직인 요소만 적는다. 제자리인 요소까지 적으면 쓸모없는 position: relative가 남는다. */
  function commit(items) {
    const moved = items.filter(({delta}) => delta.x || delta.y);
    items.filter(item => !moved.includes(item)).forEach(restoreStyle);
    if (moved.length) writeCss(moved, "element-position");
  }
  function begin(nodes) {
    const items = track(nodes);
    if (!items) return IDLE_SESSION;
    const moving = items.map(item => item.node), start = unionBox(moving.map(node => node.getBoundingClientRect()));
    let targets = null;
    return {
      /**
       * 처음 자리에서 움직인 거리(미리보기 문서 px). straight면 더 많이 움직인 축만 쓴다.
       * snapLimit 안에 맞출 선이 있으면 붙이고, 그릴 정렬선을 돌려준다.
       */
      update({dx, dy, straight = false, snapLimit = 0}) {
        const isWide = Math.abs(dx) >= Math.abs(dy);
        const isFixed = {x: straight && !isWide, y: straight && isWide};
        const x = isFixed.x ? 0 : dx, y = isFixed.y ? 0 : dy;
        let snap = {x: null, y: null, guides: []};
        if (snapLimit) {
          targets ??= snapTargets(moving);
          const box = {left: start.left + x, right: start.right + x, top: start.top + y, bottom: start.bottom + y};
          const lines = {x: isFixed.x ? [] : boxLines(box, "x"), y: isFixed.y ? [] : boxLines(box, "y")};
          snap = snapToBoxes(box, targets, snapLimit, lines);
        }
        const to = (distance, shift) => shift === null ? Math.round(distance) : distance + shift;
        for (const item of items)
          place(item, to(x, snap.x), to(y, snap.y), {x: snap.x !== null, y: snap.y !== null});
        return snap.guides;
      },
      commit: () => commit(items),
      cancel() {
        items.forEach(restoreStyle);
      }
    };
  }
  /**
   * 요소마다 다른 거리만큼 한 번에 옮긴다. shiftsOf는 화면 상자들을 받아 같은 순서로 옮길 거리를 돌려주고,
   * 맞출 수 없으면 null을 돌려준다.
   */
  function arrange(nodes, shiftsOf) {
    const items = track(nodes);
    if (!items) return;
    const shifts = shiftsOf(items.map(item => item.node.getBoundingClientRect()));
    if (!shifts) {
      items.forEach(restoreStyle);
      flash("요소가 너무 많이 겹쳐 있어서 간격을 똑같이 나눌 수 없어요.");
      return;
    }
    items.forEach((item, index) => place(item, shifts[index].x, shifts[index].y, {x: true, y: true}));
    commit(items);
  }
  return {begin, arrange};
}
