// element-resize.mjs — 고른 요소 하나의 크기를 손잡이로 바꾼다. 손잡이 위치 계산도 여기서 하고 그리기는 editor-app.mjs가 한다.
//
// 자유 배치(absolute·fixed): 여덟 방향. 끌지 않은 반대쪽 변은 제자리에 둔다.
// 일반 배치: 오른쪽·아래·오른쪽 아래. 어느 쪽으로 늘어날지는 부모의 배치가 정하므로 위치는 건드리지 않는다.
// 양쪽(left·right)으로 늘려 둔 요소는 너비를 새로 적지 않고 끈 쪽 값만 바꾼다.

import {snapToBoxes} from "/kit/snap-lines.mjs";
import {
  isAnimated,
  isLength,
  previewChanges,
  restoreStyle,
  round,
  shiftLength,
  toPx,
  trackElement
} from "./element-css.mjs";
import {
  COARSE_UNIT_PX,
  IDLE_SESSION,
  measureAxes,
  positionChanges,
  readPosition,
  snapTargets
} from "./element-move.mjs";

const FREE_HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const FLOW_HANDLES = ["e", "s", "se"];
const AXES = {
  x: {size: "width", start: "left", end: "right", startKey: "w", endKey: "e"},
  y: {size: "height", start: "top", end: "bottom", startKey: "n", endKey: "s"}
};
// 너비·높이가 먹지 않는 상자. 그림·입력칸은 inline이어도 크기를 정할 수 있다.
const UNSIZED_DISPLAY = /^(inline|contents|none|table-.+)$/;
const REPLACED = /^(img|svg|canvas|video|iframe|input|textarea|select|button|object|embed)$/;
const MIN_RATE = 0.01;
const MIN_SIZE = 1;
// 적힌 값과 보이는 크기가 이만큼 다르면 한계(max-width 등)에 걸린 것이다.
const SAME_SIZE = 0.5;
// 가운데 정렬처럼 양쪽으로 늘어나면 끈 변은 늘어난 길이의 일부만 움직인다. 이보다 덜 움직이면 변 대신 크기를 기준으로 삼는다.
const MIN_EDGE_RATE = 0.1;
// 화면에서 이보다 작은 요소에는 모서리 하나만, 이보다 짧은 변에는 모서리 손잡이만 둔다.
const SMALL_PX = 24;
const SHORT_SIDE_PX = 30;
const HANDLE_PX = 10;

/** 이 요소에 둘 손잡이 방향 */
function handlesOf(node) {
  if (node === node.ownerDocument.body || node.ownerSVGElement) return [];
  const style = node.ownerDocument.defaultView.getComputedStyle(node);
  if (UNSIZED_DISPLAY.test(style.display) && !(style.display === "inline" && REPLACED.test(node.localName))) return [];
  // 돌아간 상자는 화면의 가로·세로와 너비·높이가 어긋난다.
  const matrix = style.transform === "none" ? null : new DOMMatrix(style.transform);
  if (style.rotate !== "none" || (matrix && (!matrix.is2D || matrix.b || matrix.c))) return [];
  return /^(absolute|fixed)$/.test(style.position) ? FREE_HANDLES : FLOW_HANDLES;
}

/**
 * 손잡이를 그릴 자리(미리보기 문서 px). 캔버스 밖으로 나간 변에는 두지 않고, 캔버스 끝에 걸친 손잡이는 안쪽으로 당긴다.
 * @returns {{handle: string, x: number, y: number}[]}
 */
export function resizeHandles(node, {width, height, zoom}) {
  const box = node.getBoundingClientRect(), wide = box.width * zoom, tall = box.height * zoom;
  if (!wide || !tall) return [];
  const isSmall = Math.min(wide, tall) < SMALL_PX, inset = HANDLE_PX / 2 / zoom;
  return handlesOf(node)
      .filter(handle => {
        if (isSmall) return handle === "se";
        if (handle.length === 2) return true;
        return (handle === "n" || handle === "s" ? wide : tall) >= SHORT_SIDE_PX;
      })
      .map(handle => ({
             handle,
             x: handlePlace(box, handle, AXES.x, isSmall ? inset : 0),
             y: handlePlace(box, handle, AXES.y, isSmall ? inset : 0)
           }))
      .filter(({x, y}) => x >= -inset && y >= -inset && x <= width + inset && y <= height + inset)
      .map(({handle, x, y}) => ({
             handle,
             x: Math.min(width - inset, Math.max(inset, x)),
             y: Math.min(height - inset, Math.max(inset, y))
           }));
}

/** 손잡이가 앞 변·뒤 변·가운데 중 어디에 서는가. 작은 요소는 gap만큼 바깥으로 뺀다. */
function handlePlace(box, handle, {start, end, startKey, endKey}, gap) {
  if (handle.includes(startKey)) return box[start];
  if (handle.includes(endKey)) return box[end] + gap;
  return (box[start] + box[end]) / 2;
}

/** 부모가 남는 자리를 나눠 주는 flex 항목은 너비를 적어도 무시된다. */
function isFlexSized(node, axis) {
  const view = node.ownerDocument.defaultView, parent = view.getComputedStyle(node.parentElement);
  const style = view.getComputedStyle(node);
  if (!/flex$/.test(parent.display) || /^(absolute|fixed)$/.test(style.position)) return false;
  if (parent.flexDirection.startsWith("row") !== (axis === "x")) return false;
  return Number(style.flexGrow) > 0 || style.flexBasis !== "auto";
}

/** 한 축의 크기를 정하는 속성. grow(바깥쪽으로 늘린 CSS 거리)를 받아 변경 하나를 만든다. */
function readSize(node, axis, handle, isFree, isFlexFixed) {
  const {size, start, end, startKey} = AXES[axis];
  const style = node.ownerDocument.defaultView.getComputedStyle(node), specified = node.computedStyleMap();
  const isStart = handle.includes(startKey), used = parseFloat(style[size]) || 0;
  const isStretched =
      isFree && !isLength(specified.get(size)) && [start, end].every(name => isLength(specified.get(name)));
  if (isStretched) {
    const name = isStart ? start : end, base = String(specified.get(name));
    const change = grow => ({name, base, isChanged: grow !== 0, shift: value => shiftLength(value, -grow)});
    return {axis, isStart, isStretched, used, change};
  }
  const value = String(specified.get(size));
  // 최대 너비에 걸리거나 flex가 줄인 요소는 적힌 값과 보이는 크기가 다르다. 보이는 크기에서 시작해야 바로 따라온다.
  const isPlain = /px$/.test(value) && !value.includes("(");
  const isComputed = isFlexFixed || !isLength(value) || (isPlain && Math.abs(parseFloat(value) - used) > SAME_SIZE);
  const base = isComputed ? toPx(used) : value;
  const change = grow =>
      ({name: size, base, isComputed, isChanged: grow !== 0, shift: text => shiftLength(text, grow)});
  return {axis, isStart, isStretched, used, change};
}

/**
 * 손잡이로 크기 바꾸기. @param {object} view 편집기 상태와 저장 함수
 * @returns {{begin: function(Element, string): {update: function, commit: function, cancel: function}}}
 */
export function createElementResize({S, label, commitEditing, flash, writeCss}) {
  function begin(node, handle) {
    if (S.editing) commitEditing();
    const item = trackElement(node);
    const refuse = reason => {
      restoreStyle(item);
      flash(reason);
      return IDLE_SESSION;
    };
    if (!S.editable) return refuse("스크립트가 <style>을 바꾸는 컴포넌트라 크기를 바꿀 수 없어요.");
    const axes =
        Object.keys(AXES).filter(axis => handle.includes(AXES[axis].startKey) || handle.includes(AXES[axis].endKey));
    const isFree = handlesOf(node) === FREE_HANDLES;
    if (axes.some(axis => isFlexSized(node, axis))) item.fixed = [["flex", "none"]];
    const sizes = axes.map(axis => readSize(node, axis, handle, isFree, item.fixed.length > 0));
    // 늘려 둔 축은 끈 쪽 값만 바꾸므로 반대쪽을 되돌릴 일이 없다.
    const anchored = sizes.filter(size => isFree && !size.isStretched).map(size => size.axis);
    const props = isFree ? readPosition(node).props.filter(prop => anchored.includes(prop.axis)) : [];
    const names = [...sizes.map(size => size.change(0).name), ...props.map(prop => prop.name)];
    if (isAnimated(node, names)) return refuse(`${label(node)}: 애니메이션이 크기를 정해서 바꿀 수 없어요.`);

    const toLocal = isFree ? measureAxes(item, readPosition(node).props) : null;
    restoreStyle(item);
    const grow = {x: 0, y: 0};
    function preview(shift = {x: 0, y: 0}) {
      item.changes = [...sizes.map(size => size.change(grow[size.axis])), ...positionChanges(props, shift)];
      previewChanges(item, item.changes);
      return node.getBoundingClientRect();
    }
    const start = preview();
    /** CSS로 1px 바꿨을 때 화면에서 바뀌는 길이 */
    function measureRate({axis, isStart}, step) {
      const edge = isStart ? AXES[axis].start : AXES[axis].end;
      grow[axis] = step;
      const probe = preview();
      grow[axis] = 0;
      const byEdge = (probe[edge] - start[edge]) * (isStart ? -step : step);
      return !isFree && byEdge > MIN_EDGE_RATE ? byEdge : (probe[AXES[axis].size] - start[AXES[axis].size]) * step;
    }
    for (const size of sizes) {
      // 최대 크기에 닿아 있으면 늘려서는 잴 수 없으므로 줄여 본다.
      size.rate = [1, -1].map(step => measureRate(size, step)).find(rate => rate >= MIN_RATE);
      if (!size.rate) return refuse(`${label(node)}: 배치가 크기를 정해서 바꿀 수 없어요.`);
      size.digits = size.rate > COARSE_UNIT_PX ? 2 : 0;
    }
    preview();
    let targets = null;

    /** 끈 변을 정렬선에 붙인다. */
    function snapEdges(dx, dy, limit) {
      targets ??= snapTargets([node]);
      const box = {left: start.left, right: start.right, top: start.top, bottom: start.bottom}, lines = {};
      for (const {axis, isStart} of sizes) {
        const edge = isStart ? AXES[axis].start : AXES[axis].end;
        box[edge] += axis === "x" ? dx : dy;
        lines[axis] = [box[edge]];
      }
      return snapToBoxes(box, targets, limit, lines);
    }
    const growBoth = ratio => {
      for (const {axis, used, digits} of sizes)
        grow[axis] = round(used * ratio, digits);
    };
    /** 두 축을 같은 비율로 맞춘다. 더 많이 바뀐 축을 따르되, 한 축이 한계에 닿으면 다른 축도 거기서 멈춘다. */
    function keepRatio() {
      const byChange = (a, b) => Math.abs(a) - Math.abs(b);
      const wanted = sizes.map(({axis, used}) => grow[axis] / used).sort(byChange).at(-1);
      growBoth(Math.max(wanted, ...sizes.map(({used}) => (MIN_SIZE - used) / used)));
      preview();
      // max-width 같은 한계는 종류가 많아서 식으로 풀지 않고 실제로 바뀐 크기를 잰다.
      const style = node.ownerDocument.defaultView.getComputedStyle(node);
      const reached = sizes.map(({axis, used}) => parseFloat(style[AXES[axis].size]) - used);
      if (sizes.some(({axis}, i) => Math.abs(reached[i] - grow[axis]) > SAME_SIZE))
        growBoth(sizes.map(({used}, i) => reached[i] / used).sort(byChange)[0]);
    }
    return {
      /** 손잡이가 움직인 거리(미리보기 문서 px). 모서리에서 straight면 가로세로 비율을 지킨다. 그릴 정렬선을 돌려준다. */
      update({dx, dy, straight = false, snapLimit = 0}) {
        const isRatio = straight && sizes.length === 2 && sizes.every(size => size.used > 0);
        const snap = snapLimit && !isRatio ? snapEdges(dx, dy, snapLimit) : {x: null, y: null, guides: []};
        for (const {axis, isStart, rate, digits} of sizes) {
          const distance = axis === "x" ? dx : dy, isSnapped = snap[axis] !== null;
          const moved = isSnapped ? distance + snap[axis] : Math.round(distance);
          grow[axis] = round(moved * (isStart ? -1 : 1) / rate, isSnapped ? 2 : digits);
        }
        if (isRatio) keepRatio();
        for (const {axis, used} of sizes)
          grow[axis] = Math.max(grow[axis], Math.min(0, MIN_SIZE - used));
        const box = preview();
        if (!props.length) return snap.guides;
        // 커진 만큼 반대쪽 변이 밀렸으면 되돌린다. transform으로 가운데를 맞춘 요소와 최대 크기에 걸린 요소도 실제 자리로 잰다.
        const drift = {x: 0, y: 0};
        for (const {axis, isStart} of sizes.filter(size => anchored.includes(size.axis))) {
          const edge = isStart ? AXES[axis].end : AXES[axis].start;
          drift[axis] = start[edge] - box[edge];
        }
        const shift = toLocal(drift.x, drift.y, {x: true, y: true});
        if (shift.x || shift.y) preview(shift);
        return snap.guides;
      },
      commit() {
        if (grow.x || grow.y)
          writeCss([item], "element-size");
        else
          restoreStyle(item);
      },
      cancel() {
        restoreStyle(item);
      }
    };
  }
  return {begin};
}
