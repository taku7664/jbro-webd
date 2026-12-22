// tree-drag.mjs — 계층(tree.mjs)의 줄을 끌어 순서와 부모를 바꾼다. 놓일 자리 표시, 자동 스크롤, 접힌 줄 펼치기를 맡는다.
// 무엇을 어디에 놓을 수 있는지와 실제로 옮기는 일은 쓰는 쪽이 정한다. 끄는 중 Esc는 취소다.
// 터치는 화면 스크롤에 쓰므로 끌기로 받지 않는다. 쓰는 쪽은 메뉴 같은 다른 방법도 함께 둔다.
import {pointerDrag} from "./pointer-drag.mjs";

const START_PX = 4;
const EDGE_PX = 24;
const MAX_SCROLL_PX = 12;
const EXPAND_MS = 700;

const rowOf = item => item.querySelector(":scope > .tree-row");

/** 줄 안의 높이로 본 자리들. 앞에 있는 것부터 놓을 수 있는지 본다. */
function placesAt(item, y) {
  const {top, height} = rowOf(item).getBoundingClientRect(), ratio = (y - top) / height;
  // 펼친 줄의 아래쪽은 화면에서 첫 자식 바로 위다.
  const below = item.getAttribute("aria-expanded") === "true" ? "first" : "after";
  const near = ratio < 0.5 ? ["before", below] : [below, "before"];
  return ratio > 0.25 && ratio < 0.75 ? ["inside", ...near] : [near[0], "inside"];
}

/**
 * @param {HTMLElement} root bindTree를 건 계층
 * @param {object} options
 * @param {(item: HTMLElement) => HTMLElement[]} options.sources 그 줄을 끌 때 함께 옮길 줄들. 비면 끌지 않는다
 * @param {(sources: HTMLElement[], target: HTMLElement, place: "before"|"after"|"first"|"inside") => boolean} options.canDrop
 *   place: 줄의 앞·뒤(형제), 첫 자식, 마지막 자식
 * @param {(sources: HTMLElement[], target: HTMLElement, place: string) => void} options.drop
 */
export function bindTreeDrag(root, {sources, canDrop, drop}) {
  let drag = null;  // {items, x, y, target, place, frame, timer}

  function show(target, place) {
    if (drag.target === target && drag.place === place) return;
    clearTimeout(drag.timer);
    drag.target?.removeAttribute("data-drop");
    Object.assign(drag, {target, place});
    if (!target) return;
    target.setAttribute("data-drop", place);
    if (place === "inside" && target.getAttribute("aria-expanded") === "false")
      drag.timer = setTimeout(() => target.querySelector(":scope > .tree-row > .tree-toggle").click(), EXPAND_MS);
  }
  function aim() {
    const hit = document.elementFromPoint(drag.x, drag.y);
    let target = null, places = [];
    if (hit && root.contains(hit)) {
      target = hit.closest(".tree-row")?.parentElement;
      if (target)
        places = placesAt(target, drag.y);
      else {
        // 마지막 줄 아래의 빈 곳은 맨 위 요소의 끝이다.
        target = root.querySelector(".tree-item");
        places = ["inside"];
      }
    }
    const place = places.find(place => canDrop(drag.items, target, place));
    show(place ? target : null, place ?? null);
  }
  function scroll() {
    const box = root.getBoundingClientRect();
    const over = Math.max(drag.y - (box.bottom - EDGE_PX), 0) - Math.max(box.top + EDGE_PX - drag.y, 0);
    const before = root.scrollTop;
    if (over) root.scrollTop += Math.sign(over) * Math.min(Math.abs(over) / 2, MAX_SCROLL_PX);
    if (root.scrollTop !== before) aim();
    drag.frame = requestAnimationFrame(scroll);
  }
  function begin(press) {
    const items = sources(press.item);
    if (!items.length) return false;
    drag = {items, x: 0, y: 0, target: null, place: null, frame: 0, timer: 0};
    root.setAttribute("data-dragging", "");
    for (const item of items)
      item.setAttribute("data-dragging", "");
    addEventListener("keydown", onKey, true);
    drag.frame = requestAnimationFrame(scroll);
    return true;
  }
  function finish() {
    if (!drag) return null;
    const ended = {...drag};
    cancelAnimationFrame(drag.frame);
    show(null, null);
    root.removeAttribute("data-dragging");
    for (const item of drag.items)
      item.removeAttribute("data-dragging");
    removeEventListener("keydown", onKey, true);
    drag = null;
    return ended;
  }
  function onKey(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finish();
  }
  /** 끌고 나서 떼면 누른 줄에 클릭이 온다. 선택이 바뀌지 않게 그 한 번만 막는다. */
  function swallowClick() {
    const stop = event => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    root.addEventListener("click", stop, {capture: true, once: true});
    setTimeout(() => root.removeEventListener("click", stop, true));
  }
  pointerDrag(
      root, {
        start(event) {
          const pick = event.target.closest(".tree-pick");
          if (!pick || event.pointerType === "touch") return null;
          return {item: pick.closest(".tree-item"), x: event.clientX, y: event.clientY, isStarted: false};
        },
        move(event, press) {
          if (!press.isStarted) {
            if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < START_PX) return;
            press.isStarted = true;
            if (!begin(press)) return;
          }
          if (!drag) return;
          drag.x = event.clientX;
          drag.y = event.clientY;
          aim();
        },
        end(_, press) {
          if (press.isStarted) swallowClick();
          const ended = finish();
          if (ended?.target) drop(ended.items, ended.target, ended.place);
        },
        cancel: finish
      },
      {capture: event => event.target.closest(".tree-pick")});
}
