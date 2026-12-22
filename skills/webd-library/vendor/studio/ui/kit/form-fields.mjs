import {studioElement as el, addSearchClear} from "./studio-ui.mjs";
import {icon} from "./icons.mjs";

/**
 * 돋보기와 지우기 버튼을 포함한 검색창. 필터링은 input의 input 이벤트로 처리한다.
 * HTML에 이미 있는 입력란을 쓰려면 input을 넘긴다. id·이벤트는 그대로이고, 검색창이 그 입력란 자리에 들어간다.
 * @param {string} label 화면 읽기 이름
 * @param {string} [placeholder]
 * @param {{input?: HTMLInputElement|null}} [options]
 * @returns {{root: HTMLElement, input: HTMLInputElement}}
 */
export function searchField(label, placeholder = label, {input = null} = {}) {
  const root = el("div", {class: "ui-input-group ui-search-field"});
  if (input) {
    Object.assign(input, {type: "search", placeholder});
    input.classList.add("ui-input");
    input.setAttribute("aria-label", label);
    input.before(root);
  } else {
    input = el("input", {class: "ui-input", type: "search", "aria-label": label, placeholder});
  }
  root.append(icon("search"), input);
  addSearchClear(input, icon("clear"));
  root.addEventListener("click", event => {
    if (event.target === root || event.target.closest(".ic") === root.firstElementChild) input.focus();
  });
  return {root, input};
}

/** 글자 + 컨트롤을 위아래로 둔 이름표 */
export const field = (label, control, tip = null) =>
    el("label", {class: "ui-label", "data-tip": tip}, el("span", {text: label}), control);

/** 소수도 받는 숫자 칸. 비우면 empty 값(기본 NaN)을 넘긴다. */
export function numberInput(value, change, {empty = NaN, ...attrs} = {}) {
  const input = el("input", {class: "ui-input", inputmode: "decimal", ...attrs});
  input.value = value == null || (typeof value === "number" && !Number.isFinite(value)) ? "" : String(value);
  input.addEventListener("input", () => {
    const text = input.value.trim();
    change(text === "" ? empty : Number(text));
  });
  return input;
}

/** choices: [[value, label]] */
export function selectInput(choices, value, change, attrs = {}) {
  const select = el(
      "select", {class: "ui-select", ...attrs},
      ...choices.map(
          ([v, label]) => el(
              "option", {ownerDocument: attrs.ownerDocument, value: v, text: label, selected: v === value || null})));
  select.value = value ?? "";
  if (change) select.addEventListener("change", () => change(select.value));
  return select;
}

export const rangeInput = (label, min, max, step, value, change) => {
  const input = el("input", {class: "ui-range", type: "range", min, max, step, value, "aria-label": label});
  input.oninput = () => change(input.valueAsNumber);
  return input;
};

// 입력 중인 부호와 소수점은 유지하고 포커스를 옮길 때 마지막 유효값으로 정리한다.
export function numericInput(label, initial, min, max, change) {
  const round = n => Number(n.toPrecision(6));
  let current = initial, group;
  const input = numberInput(round(initial), n => {
    if (!Number.isFinite(n) || n < min || n > max) return;
    current = n;
    change(n, group);
  }, {"aria-label": label, class: "ui-input ui-numeric"});
  input.onfocus = () => {
    group = Symbol();
    current = Number(input.value);
    input.select();
  };
  input.onblur = () => { input.value = round(current); };
  input.onkeydown = e => {
    if (e.key === "Enter") input.blur();
  };
  return input;
}

// 한 행에는 속성 하나만 둔다. 보조 값은 같은 속성의 숫자 입력 또는 읽기 전용 출력이다.
export function propertyRow(label, control, value) {
  if (!control.id) control.id = "ui-property-" + crypto.randomUUID();
  const title = el("label", { class: "ui-label", for: control.id, text: label });
    const row = el("div", {class: "ui-property"}, title, control, value);
    if (!control.hasAttribute("aria-label") && !control.hasAttribute("aria-labelledby"))
      control.setAttribute("aria-label", label);
    if (value?.matches("input") && !value.hasAttribute("aria-label") && !value.hasAttribute("aria-labelledby"))
      value.setAttribute("aria-label", label + " 입력");
    return row;
}
