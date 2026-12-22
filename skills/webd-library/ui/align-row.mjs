// align-row.mjs — 스타일 탭 위쪽의 정렬·간격 버튼 줄. 요소를 둘 이상 골랐을 때만 나온다.
// 거리 계산은 kit snap-lines.mjs, 위치를 적는 일은 element-move.mjs가 한다.

import {icon} from "/kit/icons.mjs";
import {alignBoxes, distributeBoxes} from "/kit/snap-lines.mjs";
import {studioElement, studioIconButton} from "/kit/studio-ui.mjs";
import {outermost} from "./element-move.mjs";

const ALIGN = [
  ["align-left", "왼쪽 맞춤", "x", "start"], ["align-center", "가로 가운데 맞춤", "x", "center"],
  ["align-right", "오른쪽 맞춤", "x", "end"], ["align-top", "위쪽 맞춤", "y", "start"],
  ["align-middle", "세로 가운데 맞춤", "y", "center"], ["align-bottom", "아래쪽 맞춤", "y", "end"]
];
const DISTRIBUTE = [["distribute-x", "가로 간격 같게", "x"], ["distribute-y", "세로 간격 같게", "y"]];
const MIN_ALIGN = 2;
// 둘 사이에는 간격이 하나뿐이라 나눌 것이 없다.
const MIN_DISTRIBUTE = 3;

/** @param {Element[]} nodes 고른 요소 @param {function} arrange element-move.mjs의 arrange @returns {Element|null} */
export function alignRow(nodes, arrange) {
  const count = outermost(nodes).length;
  if (count < MIN_ALIGN) return null;
  const button = (name, label, axis, shiftsOf, disabled = false) => {
    const run = () => arrange(
        nodes, boxes => shiftsOf(boxes)?.map(shift => axis === "x" ? {x: shift, y: 0} : {x: 0, y: shift}) ?? null);
    return studioIconButton(icon(name), label, run, {class: "ui-icon-row ui-icon-quiet", "data-key": name, disabled});
  };
  return studioElement(
      "div", {class: "align-row", role: "group", "aria-label": "정렬"},
      ...ALIGN.map(([name, label, axis, line]) => button(name, label, axis, boxes => alignBoxes(boxes, axis, line))),
      ...DISTRIBUTE.map(
          ([name, label, axis]) =>
              button(name, label, axis, boxes => distributeBoxes(boxes, axis), count < MIN_DISTRIBUTE)));
}
