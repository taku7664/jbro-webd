// 서버 편집기와 파일로 여는 목록에서 함께 쓰는 DOM 컨트롤.
export function studioElement(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (name === "text") node.textContent = value;
    else if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children) if (child != null) node.append(child);
  return node;
}

// 손잡이와 빈 배경은 같은 드래그 영역이고 내부 버튼은 각자의 동작을 유지한다.
export function attachDragHandle(surface, glyph, tip, onStart) {
  surface.classList.add("ui-drag-surface");
  surface.prepend(studioElement("span", {class:"ui-drag-handle", "data-tip":tip}, glyph));
  surface.addEventListener("pointerdown", event => {
    if (!event.target.closest("button")) onStart(event);
  });
}

export function studioIconButton(glyph, label, action, attrs = {}) {
  const {class:variant = "", ...options} = attrs;
  return studioElement("button", {type:"button", class:"ui-icon-button " + variant,
    "aria-label":label, "data-tip":label, onclick:action, ...options}, glyph);
}

export function addSearchClear(input, glyph) {
  input.classList.add("ui-search-input");
  const clear = studioIconButton(glyph, "검색어 지우기", () => {
    input.value = "";
    input.dispatchEvent(new Event("input", {bubbles:true}));
    input.focus();
  }, {class:"ui-icon-quiet ui-search-clear"});
  input.after(clear);
  return clear;
}

export function stepControlFocus(event, controls, axis) {
  const index = controls.indexOf(event.target.closest("button"));
  if (index < 0 || !controls.length) return null;
  const previous = axis === "vertical" ? "ArrowUp" : "ArrowLeft";
  const next = axis === "vertical" ? "ArrowDown" : "ArrowRight";
  let destination;
  if (event.key === previous) destination = (index + controls.length - 1) % controls.length;
  else if (event.key === next) destination = (index + 1) % controls.length;
  else if (event.key === "Home") destination = 0;
  else if (event.key === "End") destination = controls.length - 1;
  else return null;
  event.preventDefault();
  event.stopPropagation();
  controls[destination].focus();
  return controls[destination];
}

export function radioChoiceGroup(label, className, choices, value, change, afterSelect) {
  const group = studioElement("div", {class:`ui-choice-group ${className}`, role:"radiogroup", "aria-label":label});
  for (const choice of choices) {
    const checked = choice.value === value;
    const button = studioElement("button", {...choice.attrs, type:"button", role:"radio",
      "aria-label":choice.label, "aria-checked":String(checked), tabindex:checked ? 0 : -1},
      ...choice.content);
    button.onclick = () => {
      for (const other of group.children) {
        other.setAttribute("aria-checked", String(other === button));
        other.tabIndex = other === button ? 0 : -1;
      }
      change(choice.value);
    };
    group.append(button);
  }
  group.addEventListener("keydown", event => {
    const next = stepControlFocus(event, [...group.querySelectorAll('[role="radio"]:not(:disabled)')], "horizontal");
    if (!next) return;
    next.click();
    afterSelect?.(next);
  });
  return group;
}

export function showShortcutHelp(shortcuts, glyph) {
  let dialog = document.getElementById("help");
  if (!dialog) {
    const el = studioElement;
    const byAction = new Map();
    for (const [key, action] of shortcuts) {
      if (!byAction.has(action)) byAction.set(action, new Set());
      byAction.get(action).add(key);
    }
    dialog = el("dialog", {id:"help", class:"help ui-dialog", "aria-labelledby":"help-title"},
      el("h2", {id:"help-title"}, glyph("info"), "단축키"),
      el("dl", {}, ...[...byAction].map(([action, keys]) => el("div", {class:"shortcut-chip"},
        el("dt", {text:action}), el("dd", {}, ...[...keys].map(key => el("kbd", {text:key})))))),
      el("form", {method:"dialog"}, el("button", {class:"ui-control", text:"닫기"})));
    document.body.append(dialog);
  }
  dialog.showModal();
}

export function menuPanel(label, variant = "") {
  return studioElement("div", {class:"mb-menu " + variant, role:"menu", "aria-label":label});
}

export function menuItem({label, glyph, key, checked, disabled, tip, toggle, className = ""}) {
  const hasCheck = typeof checked === "boolean";
  const item = studioElement("button", {type:"button", class:"mb-item " + className,
    role:hasCheck ? "menuitemcheckbox" : "menuitem", "aria-checked":hasCheck ? String(checked) : null,
    disabled, "data-tip":tip},
    studioElement("span", {class:"mb-ic"}, glyph),
    studioElement("span", {class:"mb-label", text:label}),
    studioElement("kbd", {class:"mb-key", text:key || ""}));
  if (toggle) {
    item.classList.add("mb-toggle");
    item.append(studioElement("span", {class:"ui-switch", "aria-hidden":"true"}));
  }
  return item;
}

let closeActivePopup;
export function openStudioPopup(panel, {anchor, x, y, onClose, restoreFocus}) {
  closeActivePopup?.();
  const events = new AbortController();
  function close(restore = false) {
    events.abort();
    panel.remove();
    closeActivePopup = undefined;
    onClose?.();
    if (restore) {
      if (restoreFocus) restoreFocus();
      else anchor?.focus({preventScroll:true});
    }
  }
  closeActivePopup = close;
  document.body.append(panel);
  const rect = anchor?.getBoundingClientRect();
  const left = rect ? rect.right - panel.offsetWidth : x;
  const top = rect ? (rect.bottom + 6 + panel.offsetHeight > innerHeight ? rect.top - 6 - panel.offsetHeight : rect.bottom + 6) : y;
  panel.style.left = Math.max(4, Math.min(innerWidth - panel.offsetWidth - 4, left)) + "px";
  panel.style.top = Math.max(4, Math.min(innerHeight - panel.offsetHeight - 4, top)) + "px";
  const items = () => [...panel.querySelectorAll(".mb-item:not(:disabled)")];
  panel.tabIndex = -1;
  (items()[0] || panel).focus();
  panel.addEventListener("keydown", event => {
    if (stepControlFocus(event, items(), "vertical")) return;
    if (event.key === "Escape") { event.preventDefault(); close(true); }
    else if (event.key === "Tab") close(true);
    event.stopPropagation();
  });
  window.addEventListener("pointerdown", event => { if (!panel.contains(event.target)) close(); }, {capture:true,signal:events.signal});
  for (const type of ["resize","blur"]) window.addEventListener(type, () => close(), {signal:events.signal});
  return close;
}
