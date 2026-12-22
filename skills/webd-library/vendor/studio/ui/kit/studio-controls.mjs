import {radioChoiceGroup, openMenu, studioIconButton} from "./studio-ui.mjs";
import {icon} from "./icons.mjs";
import {elementIcon} from "./element-heading.mjs";

/** 하나만 고르는 칸. iconOnly면 아이콘만 보이고 이름은 aria-label·툴팁으로 */
export function segments(name, choices, value, change, {iconOnly = false} = {}) {
  return radioChoiceGroup(
      name, "ui-segments",
      choices.map(([key, label, glyph, tip]) => ({
                    value: key,
                    label,
                    attrs: {"data-mode": key, "data-tip": tip},
                    content: iconOnly && glyph ? [icon(glyph)] : [glyph ? icon(glyph) : null, label],
                  })),
      value, change);
}

export function fillChip(control, labels, target, tag) {
  control.classList.add("ui-element-chip");
  const text = document.createElement("span");
  text.className = "ui-chip-name";
  text.textContent = labels[0];
  control.replaceChildren(
      target?.localName || tag ? elementIcon(target?.localName ? target : {localName: tag}) : icon("pick"), text);
  if (labels.length > 1) {
    const count = document.createElement("span");
    count.className = "ui-badge";
    count.textContent = "+" + (labels.length - 1);
    control.append(count);
  }
  control.dataset.tip = labels.join(", ");
}

export function stepper({label, value, min, max, unit, commit, step, decrease, increase, key}) {
  const group = document.createElement("span");
  group.className = "ui-input-group ui-stepper";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", label);
  const input = document.createElement("input");
  input.className = "ui-input";
  input.type = "text";
  input.inputMode = "numeric";
  input.value = String(value);
  input.setAttribute("aria-label", label + " (" + unit + ")");
  input.dataset.xp = key;
  const normalize = () => {
    const number = Number(input.value.trim());
    const next =
        input.value.trim() && Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : value;
    input.value = String(next);
    if (next !== value) {
      value = next;
      commit(next);
    }
  };
  input.onfocus = () => input.select();
  input.onchange = normalize;
  input.onkeydown = e => {
    if (e.key === "Enter") {
      e.preventDefault();
      normalize();
      input.select();
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      input.value = String(value);
      input.blur();
    }
  };
  const suffix = document.createElement("span");
  suffix.textContent = unit;
  const field = document.createElement("label");
  field.append(input, suffix);
  function button(direction, name) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.xp = key + direction;
    b.setAttribute("aria-label", name);
    b.dataset.tip = name;
    b.append(icon(direction < 0 ? "minus" : "plus"));
    b.onclick = () => step(direction);
    return b;
  }
  const minus = button(-1, decrease), plus = button(1, increase);
  group.append(minus, field, plus);
  function update(next) {
    value = next;
    if (document.activeElement !== input) input.value = String(next);
    minus.disabled = next <= min;
    plus.disabled = next >= max;
  }
  update(value);
  return {group, input, update};
}

export function extraActions(label, controls) {
  const details = document.createElement("details");
  details.className = "ui-extra-actions";
  const toggle = document.createElement("summary");
  toggle.className = "ui-icon-button ui-icon-quiet ui-icon-compact";
  toggle.append(icon("more"));
  toggle.setAttribute("aria-label", label + " 추가 작업");
  toggle.dataset.tip = "추가 작업";
  const list = document.createElement("div");
  list.className = "ui-extra-list";
  list.append(...controls);
  details.append(toggle, list);
  list.addEventListener("click", () => { details.open = false; });
  details.onkeydown = e => {
    if (e.key === "Escape") {
      e.stopPropagation();
      details.open = false;
      toggle.focus();
    }
  };
  details.onfocusout = e => {
    if (!details.contains(e.relatedTarget)) details.open = false;
  };
  return details;
}

export function composer(input, target, send) {
  const box = document.createElement("div");
  box.className = "ui-input-group ui-composer";
  input.rows = 1;
  input.classList.add("ui-compose-input");
  send.classList.remove("ui-control");
  send.classList.add("ui-icon-button", "ui-compose-send");
  send.replaceChildren(icon("send"));
  box.append(input, target, send);
  return box;
}

/** 바로 적용되는 켜고 끄기. button[role=switch][aria-checked] 안에 .ui-switch와 이름을 둔다. tip은 툴팁(설명). */
export function switchButton(label, checked, change, {tip = null, disabled = false} = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ui-control ui-quiet ui-switch-button";
  button.setAttribute("role", "switch");
  button.setAttribute("aria-checked", String(Boolean(checked)));
  if (tip) button.dataset.tip = tip;
  button.disabled = disabled;
  const mark = document.createElement("span");
  mark.className = "ui-switch";
  mark.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.textContent = label;
  button.append(mark, text);
  button.onclick = () => {
    const next = button.getAttribute("aria-checked") !== "true";
    button.setAttribute("aria-checked", String(next));
    change(next);
  };
  return button;
}

/**
 * 더보기(⋯) 버튼과 메뉴. items: 메뉴 항목 배열(studio-ui.mjs renderMenu와 같은 모양, 아이콘 이름은 icon 또는 glyph) 또는 그 배열을 돌려주는 함수.
 * 함수로 넘기면 열 때마다 다시 읽어 그때의 상태(비활성)를 보여 준다.
 */
export function moreMenuButton(label, items) {
  const button = studioIconButton(icon("more"), label, () => {
    const list = (typeof items === "function" ? items() : items)
                     .map(
                         item => item && !item.icon && typeof item.glyph === "string" ?
                             {...item, icon: item.glyph, glyph: undefined} :
                             item);
    const close =
        openMenu(list, {anchor: button}, {label, icon, onClose: () => button.setAttribute("aria-expanded", "false")});
    if (close) button.setAttribute("aria-expanded", "true");
  }, {class: "ui-icon-quiet", "aria-haspopup": "menu", "aria-expanded": "false"});
  return button;
}
