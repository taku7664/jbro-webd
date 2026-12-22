// color-picker.mjs — 색 고르기: 채도·명도 칸, 색상 막대(.ui-range), 16진 입력, 최근 색. alpha를 주면 불투명도 막대도 나온다.
// 사용: const picker = colorPicker({value: [217, 38, 106], change: rgb => …});  panel.append(picker.element)
//       picker.set(rgb)는 밖에서 색을 바꿀 때(스포이트), picker.remember(rgb)는 최근 색에 넣을 때(획을 끝냈을 때)
import {pointerDrag} from "./pointer-drag.mjs";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * RGB(0~255) → HSV(h 0~360, s·v 0~1).
 * @param {number[]} rgb
 * @returns {number[]}
 */
export function rgbToHsv([r, g, b]) {
  r /= 255, g /= 255, b /= 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}

/**
 * HSV → RGB(0~255 정수).
 * @param {number[]} hsv
 * @returns {number[]}
 */
export function hsvToRgb([h, s, v]) {
  const f = n => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * clamp(Math.min(k, 4 - k), 0, 1)));
  };
  return [f(5), f(3), f(1)];
}

/** @param {number[]} rgb @returns {string} "#RRGGBB" */
export const rgbToHex = rgb =>
    "#" + rgb.map(c => clamp(Math.round(c), 0, 255).toString(16).padStart(2, "0")).join("").toUpperCase();

/** @param {string} text "#RGB"·"#RRGGBB"(# 없어도 됨) @returns {number[]|null} 못 읽으면 null */
export function hexToRgb(text) {
  let hex = String(text).trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(hex)) hex = [...hex].map(c => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
  return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
}

const make = (tag, cls, attrs = {}) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const [k, v] of Object.entries(attrs))
    node.setAttribute(k, v);
  return node;
};

/**
 * 색 고르기.
 * @param {{label?: string, value?: number[], alpha?: number|null, change: (rgb: number[], alpha: number|null) => void,
 *   recent?: number[][], keep?: number}} options
 *   label: 화면 읽기 이름, value: 처음 색, alpha: 처음 불투명도(0~1, 안 쓰면 null), change: 사용자가 바꿀 때마다,
 *   recent: 처음 최근 색, keep: 최근 색 수
 * @returns {{element: HTMLElement, value: () => number[], set: (rgb: number[], alpha?: number) => void,
 *   remember: (rgb?: number[]) => void}}
 */
export function colorPicker({label = "색", value = [0, 0, 0], alpha = null, change, recent = [], keep = 6}) {
  let hsv = rgbToHsv(value), rgb = [...value], recents = recent.slice(0, keep), opacity = alpha;
  const element = make("div", "ui-color-picker", {role: "group", "aria-label": label});
  const field = make("div", "ui-color-field", {role: "slider", tabindex: "0", "aria-label": label + " 채도·명도"});
  const thumb = make("span", "ui-color-thumb", {"aria-hidden": "true"});
  field.append(thumb);
  const hue = make(
      "input", "ui-range ui-color-hue",
      {type: "range", min: "0", max: "360", step: "1", "aria-label": label + " 색상"});
  const fade = make(
      "input", "ui-range ui-color-alpha",
      {type: "range", min: "0", max: "100", step: "1", "aria-label": label + " 불투명도", "data-tip": "불투명도"});
  const chip = make("span", "ui-color-chip", {"aria-hidden": "true"});
  const hex =
      make("input", "ui-input ui-color-hex", {"aria-label": label + " 16진 값", spellcheck: "false", maxlength: "7"});
  const list = make("div", "ui-color-recent", {role: "group", "aria-label": "최근 색"});
  const line = make("div", "ui-color-line");
  line.append(chip, hex, list);
  element.append(field, hue, ...(alpha === null ? [] : [fade]), line);

  function paint() {
    const pure = hsvToRgb([hsv[0], 1, 1]);
    element.style.setProperty("--ui-color-pure", `rgb(${pure.join(" ")})`);
    element.style.setProperty("--ui-color-solid", `rgb(${rgb.join(" ")})`);
    element.style.setProperty("--ui-color-now", `rgb(${rgb.join(" ")} / ${opacity ?? 1})`);
    thumb.style.left = hsv[1] * 100 + "%";
    thumb.style.top = (1 - hsv[2]) * 100 + "%";
    field.setAttribute("aria-valuetext", `채도 ${Math.round(hsv[1] * 100)}%, 명도 ${Math.round(hsv[2] * 100)}%`);
    hue.value = String(Math.round(hsv[0]));
    fade.value = String(Math.round((opacity ?? 1) * 100));
    fade.setAttribute("aria-valuetext", fade.value + "%");
    if (document.activeElement !== hex) hex.value = rgbToHex(rgb);
  }
  function renderRecent() {
    list.replaceChildren(...recents.map(color => {
      const button = make(
          "button", "ui-color-swatch", {type: "button", "aria-label": rgbToHex(color), "data-tip": rgbToHex(color)});
      button.style.setProperty("--ui-color-swatch", `rgb(${color.join(" ")})`);
      button.onclick = () => pick(color);
      return button;
    }));
  }
  function emit() {
    rgb = hsvToRgb(hsv);
    paint();
    change?.([...rgb], opacity);
  }
  function pick(color) {
    set(color);
    change?.([...rgb], opacity);
  }
  function set(color, nextOpacity = opacity) {
    opacity = nextOpacity;
    rgb = color.map(c => clamp(Math.round(c), 0, 255));
    const next = rgbToHsv(rgb);
    // 무채색이면 색상·채도를 잃으므로 지금 값을 둔다.
    if (next[1] === 0) next[0] = hsv[0];
    if (next[2] === 0) next[1] = hsv[1];
    hsv = next;
    paint();
  }
  function fieldAt(event) {
    const box = field.getBoundingClientRect();
    hsv = [
      hsv[0], clamp((event.clientX - box.left) / box.width, 0, 1),
      1 - clamp((event.clientY - box.top) / box.height, 0, 1)
    ];
    emit();
  }
  pointerDrag(field, {
    start: event => {
      field.focus();
      fieldAt(event);
      return true;
    },
    move: fieldAt,
  });
  field.onkeydown = event => {
    const step = event.shiftKey ? 0.1 : 0.01;
    const move = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step]}[event.key];
    if (!move) return;
    event.preventDefault();
    hsv = [hsv[0], clamp(hsv[1] + move[0], 0, 1), clamp(hsv[2] + move[1], 0, 1)];
    emit();
  };
  hue.oninput = () => {
    hsv = [hue.valueAsNumber, hsv[1], hsv[2]];
    emit();
  };
  fade.oninput = () => {
    opacity = fade.valueAsNumber / 100;
    paint();
    change?.([...rgb], opacity);
  };
  hex.onchange = () => {
    const color = hexToRgb(hex.value);
    if (color) pick(color);
    hex.value = rgbToHex(rgb);
  };
  hex.onkeydown = event => {
    if (event.key === "Enter") hex.blur();
  };
  paint();
  renderRecent();
  return {
    element,
    value: () => [...rgb],
    set,
    remember(color = rgb) {
      const key = rgbToHex(color);
      recents = [[...color], ...recents.filter(c => rgbToHex(c) !== key)].slice(0, keep);
      renderRecent();
    },
  };
}
