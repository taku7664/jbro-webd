// 목록 순서 바꾸기: 손잡이를 끌어 옮기거나, 손잡이에 포커스를 두고 ↑/↓로 한 칸씩 옮긴다.
import {icon} from "./icons.mjs";
import {studioElement as el} from "./studio-ui.mjs";

/**
 * 항목(surface)을 같은 group끼리 끌어 옮길 수 있게 하고 손잡이(.ui-drag-handle)를 돌려준다. 손잡이는 도구가 항목 안에 둔다.
 * @param {HTMLElement} surface 끌리는 항목
 * @param {{group: string, id: string, label: string, move: (direction: -1|1) => void,
 *   drop: (sourceId: string) => void, disabled?: boolean}} options
 *   move(방향): 키보드로 한 칸 옮기기, drop(끌어 온 항목 id): 그 항목을 이 자리로
 * @returns {HTMLElement}
 */
export function makeSortable(surface, {group, id, label, move, drop, disabled = false}) {
  const handle =
      el("span", {
        class: "ui-drag-handle",
        role: "button",
        tabindex: disabled ? null : "0",
        "aria-label": `${label} 옮기기`,
        "data-tip": "끌어서 옮기기\n↑/↓"
      },
         icon("grip"));
  if (disabled) return handle;
  surface.classList.add("ui-drag-surface");
  const type = `application/x-jbro-sort-${group}`;
  handle.addEventListener("pointerdown", () => { surface.draggable = true; });
  surface.addEventListener("dragstart", event => {
    if (!surface.draggable) return;
    event.dataTransfer.setData(type, id);
    event.dataTransfer.effectAllowed = "move";
  });
  surface.addEventListener("dragend", () => { surface.draggable = false; });
  surface.addEventListener("dragover", event => {
    if (!event.dataTransfer.types.includes(type)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  });
  surface.addEventListener("drop", event => {
    const source = event.dataTransfer.getData(type);
    if (!source) return;
    event.preventDefault();
    if (source !== id) drop(source);
  });
  handle.addEventListener("keydown", event => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    move(event.key === "ArrowUp" ? -1 : 1);
  });
  return handle;
}
