// color-swatches.mjs — 스타일 탭 값 줄의 색 칩. 누르면 그 줄 안에 색 선택기가 펼쳐지고, 값 글자에서 그 색만 바꾼다.
// 선택기를 줄 안에 두므로 줄에서 포커스가 나갈 때 확정하는 편집 방식(style-panel.mjs)을 그대로 따른다.

import {colorPicker} from "/kit/color-picker.mjs";
import {studioElement as el} from "/kit/studio-ui.mjs";
import {findColors, readColor, writeColor} from "./css-color.mjs";

const MAX_RECENT = 6;
let recent = [];

/**
 * @param {object} row
 * @param {string} row.key 다시 그린 뒤 포커스를 되찾을 이름
 * @param {HTMLInputElement} row.name 속성 이름 칸
 * @param {HTMLInputElement} row.value 값 칸
 * @param {() => void} row.changed 값 칸을 바꾼 뒤
 * @param {() => void} row.cancel 선택기에서 Esc를 눌러 편집을 취소할 때
 * @returns {{chips: HTMLElement, panel: HTMLElement, sync: () => void, reset: () => void, remember: () => void}}
 *   sync: 값 글자가 바뀐 뒤 칩을 맞춘다, reset: 처음 값으로 되돌린 뒤 선택기를 닫는다, remember: 확정한 색을 최근 색에 남긴다
 */
export function colorSwatches({key, name, value, changed, cancel}) {
  const chips = el("span", {class: "color-chips"});
  const panel = el("div", {class: "color-panel", tabindex: "-1"});
  let opened = -1, picker = null, hasPicked = false;
  const colors = () => findColors(name.value.trim(), value.value, (property, text) => CSS.supports(property, text));
  const chipAt = index => chips.children[index];

  function close() {
    chipAt(opened)?.setAttribute("aria-expanded", "false");
    opened = -1;
    picker = null;
    panel.replaceChildren();
  }
  function open(index) {
    const color = colors()[index], read = color && readColor(color.text);
    close();
    if (!read) return;
    opened = index;
    picker = colorPicker({
      label: name.value,
      value: read.rgb,
      alpha: read.alpha,
      recent,
      keep: MAX_RECENT,
      change(rgb, alpha) {
        const now = colors()[index];
        if (!now) return;
        value.value = value.value.slice(0, now.start) + writeColor(color.text, rgb, alpha) + value.value.slice(now.end);
        hasPicked = true;
        changed();
        sync();
      }
    });
    chipAt(index).setAttribute("aria-expanded", "true");
    panel.append(picker.element);
  }
  function sync() {
    const list = colors();
    while (chips.children.length > list.length)
      chips.lastChild.remove();
    list.forEach((color, index) => {
      const chip = chipAt(index) ?? chips.appendChild(el("button", {
        type: "button",
        class: "ui-color-swatch",
        "data-key": `${key}:c${index}`,
        "aria-expanded": "false",
        onclick: () => opened === index ? close() : open(index)
      }));
      chip.style.setProperty("--ui-color-swatch", color.text);
      chip.setAttribute("aria-label", `${name.value} 색 고르기 ${color.text}`);
      chip.dataset.tip = color.text;
    });
    if (opened >= list.length) close();
  }
  function onKey(event) {
    // 막대와 칩에서 누른 방향키·Delete가 캔버스의 요소를 옮기거나 지우지 않게 한다. 되돌리기·저장은 보낸다.
    if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
    if (event.key !== "Escape" || opened < 0) return;
    event.preventDefault();
    const chip = chipAt(opened);
    cancel();
    chip?.blur();
    chip?.focus();
  }
  chips.addEventListener("keydown", onKey);
  panel.addEventListener("keydown", onKey);
  sync();
  return {
    chips,
    panel,
    sync() {
      sync();
      // 값 칸에서 글자로 고치면 펼쳐 둔 선택기도 따라간다.
      const read = picker && readColor(colors()[opened].text);
      if (read) picker.set(read.rgb, read.alpha);
    },
    reset() {
      hasPicked = false;
      close();
      sync();
    },
    remember() {
      if (!picker || !hasPicked) return;
      picker.remember();
      const hex = String(picker.value());
      recent = [picker.value(), ...recent.filter(color => String(color) !== hex)].slice(0, MAX_RECENT);
    }
  };
}
