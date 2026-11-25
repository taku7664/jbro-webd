import {radioChoiceGroup} from "./studio-ui.mjs";
import { icon } from "./icons.mjs";
import { elementIcon } from "./element-heading.mjs";

export function segments(name, choices, value, change) {
  return radioChoiceGroup(name, "ui-segments", choices.map(([key,label,glyph,tip]) => ({
    value:key, label, attrs:{"data-mode":key, "data-tip":tip}, content:[glyph ? icon(glyph) : null, label],
  })), value, change);
}

export function fillChip(control, labels, target, tag) {
  control.classList.add("ui-element-chip");
  const text = document.createElement("span");
  text.className = "ui-chip-name";
  text.textContent = labels[0];
  control.replaceChildren(target?.localName || tag ? elementIcon(target?.localName ? target : {localName: tag}) : icon("pick"), text);
  if (labels.length > 1) {
    const count = document.createElement("span");
    count.className = "review-count";
    count.textContent = "+" + (labels.length - 1);
    control.append(count);
  }
  control.dataset.tip = labels.join(", ");
}

export function stepper({label, value, min, max, unit, commit, step, decrease, increase, key}) {
  const group = document.createElement("span");
  group.className = "ui-input-group ui-stepper"; group.setAttribute("role","group"); group.setAttribute("aria-label",label);
  const input = document.createElement("input");
  input.className = "ui-input"; input.type = "text"; input.inputMode = "numeric"; input.value = String(value);
  input.setAttribute("aria-label",label + " (" + unit + ")");
  input.dataset.xp = key;
  const normalize = () => {
    const number = Number(input.value.trim());
    const next = input.value.trim() && Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : value;
    input.value = String(next);
    if (next !== value) { value = next; commit(next); }
  };
  input.onfocus = () => input.select();
  input.onchange = normalize;
  input.onkeydown = e => {
    if (e.key === "Enter") { e.preventDefault(); normalize(); input.select(); }
    if (e.key === "Escape") { e.stopPropagation(); input.value = String(value); input.blur(); }
  };
  const suffix = document.createElement("span"); suffix.textContent = unit;
  const field = document.createElement("label"); field.append(input,suffix);
  function button(direction, name) {
    const b = document.createElement("button"); b.type = "button"; b.dataset.xp = key + direction;
    b.setAttribute("aria-label", name); b.dataset.tip = name; b.append(icon(direction < 0 ? "minus" : "plus"));
    b.onclick = () => step(direction);
    return b;
  }
  const minus = button(-1,decrease), plus = button(1,increase);
  group.append(minus,field,plus);
  function update(next) {
    value = next; if (document.activeElement !== input) input.value = String(next);
    minus.disabled = next <= min; plus.disabled = next >= max;
  }
  update(value);
  return {group,input,update};
}

export function extraActions(label, controls) {
  const details = document.createElement("details"); details.className = "ui-extra-actions";
  const toggle = document.createElement("summary"); toggle.className = "ui-icon-button ui-icon-quiet ui-icon-compact"; toggle.append(icon("more"));
  toggle.setAttribute("aria-label",label + " 추가 작업"); toggle.dataset.tip = "추가 작업";
  const list = document.createElement("div"); list.className = "ui-extra-list";
  list.append(...controls); details.append(toggle,list);
  list.addEventListener("click", () => { details.open = false; });
  details.onkeydown = e => { if (e.key === "Escape") { e.stopPropagation(); details.open=false; toggle.focus(); } };
  details.onfocusout = e => { if (!details.contains(e.relatedTarget)) details.open=false; };
  return details;
}

export function composer(input, target, send) {
  const box = document.createElement("div"); box.className = "ui-input-group review-composer";
  input.rows = 1; input.classList.add("ui-compose-input");
  send.classList.remove("ui-control"); send.classList.add("ui-icon-button","ui-compose-send"); send.replaceChildren(icon("send"));
  box.append(input,target,send);
  return box;
}
