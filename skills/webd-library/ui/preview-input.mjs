// 상태 미리보기의 단일 대상과 입력 수명. 저장 원문은 바꾸지 않는다.
import {applyWebdState, revertWebdState} from "./states.mjs";

const CONTROL =
    "button,input,select,textarea,a[href],[tabindex],[role=\"button\"],[role=\"tab\"],[contenteditable=\"true\"]";
export function previewTarget(doc, tokens = [], selected = null) {
  const visible = el =>
      el !== doc.body && el !== doc.documentElement && el.getClientRects().length && !el.closest("[hidden],[inert]");
  const owners = [...new Set(tokens.flatMap(t => t.owners || []))];
  const matches = el => !owners.length || owners.some(s => {
    try {
      return s === "*" || el.matches(s);
    } catch {
      return false;
    }
  });
  const candidates = [...doc.querySelectorAll("*")].filter(el => visible(el) && matches(el));
  const nearest = selected?.isConnected && selected !== doc.body ? selected : null;
  if (nearest) {
    if (!owners.length) {
      const control = nearest.closest(CONTROL) || nearest.querySelector(CONTROL);
      if (control && visible(control)) return control;
    }
    for (let el = nearest; el && el !== doc.body; el = el.parentElement)
      if (candidates.includes(el)) return el;
    return candidates.find(el => nearest.contains(el) && el.matches(CONTROL)) ||
        candidates.find(el => nearest.contains(el)) || null;
  }
  return candidates.find(
             el => el.matches(CONTROL) &&
                 (el === doc.activeElement || el.matches("[aria-current=\"true\"],[aria-selected=\"true\"]"))) ||
      candidates.find(el => el.matches(CONTROL) && !el.matches(":disabled")) ||
      candidates.find(el => el.matches(CONTROL)) || candidates[0] || null;
}

export function createPreviewInput(doc, onManualInput = () => {}) {
  const win = doc.defaultView;
  // 합성 마우스 입력 후 focus()가 띄우는 브라우저 기본 링만 억제한다. 작성자가 지정한 포커스 스타일의 명시도는 보존한다.
  const pointerSheet = new win.CSSStyleSheet();
  pointerSheet.replaceSync(":where([data-webd-pointer-focus]:focus) { outline: none; }");
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, pointerSheet];
  let current = null, dispatching = false;
  const run = fn => {
    const previous = dispatching;
    dispatching = true;
    try {
      return fn();
    } finally {
      dispatching = previous;
    }
  };
  const mark = (el, name, undo) => {
    const a = `data-webd-${name}`;
    if (!el.hasAttribute(a)) {
      undo.push([el, a, null]);
      el.setAttribute(a, "");
    }
  };
  const pointerFocus = (target, undo) => {
    const textInput = target.matches("textarea,[contenteditable=\"true\"]") ||
        (target.tagName === "INPUT" &&
         !["button", "submit", "reset", "checkbox", "radio", "range", "color"].includes(target.type));
    if (!textInput) mark(target, "pointer-focus", undo);
  };
  const parents = target => {
    const result = [];
    for (let e = target; e && e !== doc.documentElement; e = e.parentElement)
      result.push(e);
    return result;
  };
  const blocked = el => !el?.isConnected || el.matches(":disabled,[aria-disabled=\"true\"]") || !!el.closest("[inert]");
  const fire = (el, type, extra = {}) => {
    if (!el?.isConnected) return false;
    const r = el.getBoundingClientRect(), pointer = type.startsWith("pointer");
    const Ctor = pointer ? win.PointerEvent : win.MouseEvent;
    return el.dispatchEvent(new Ctor(type, {
      bubbles: !type.endsWith("enter") && !type.endsWith("leave"),
      cancelable: true,
      composed: true,
      view: win,
      clientX: r.x + r.width / 2,
      clientY: r.y + r.height / 2,
      button: 0,
      buttons: 0,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
      ...extra
    }));
  };
  const enter = el => {
    fire(el, "pointerover");
    for (const p of parents(el).reverse())
      fire(p, "pointerenter");
    fire(el, "mouseover");
    for (const p of parents(el).reverse())
      fire(p, "mouseenter");
    fire(el, "pointermove", {movementX: 1});
    fire(el, "mousemove", {movementX: 1});
  };
  const leave = el => {
    fire(el, "pointerout");
    for (const p of parents(el))
      fire(p, "pointerleave");
    fire(el, "mouseout");
    for (const p of parents(el))
      fire(p, "mouseleave");
  };
  // 링크 이동·폼 제출 때문에 편집 화면을 벗어나지 않도록 기본 동작만 막는다.
  const guardClick = e => {
    if (dispatching && e.target.closest?.("a[href]")) e.preventDefault();
  };
  const guardSubmit = e => {
    if (dispatching) e.preventDefault();
  };
  const keyboard = e => {
    if (!dispatching && e.isTrusted && current) {
      clear({keepFocus: true});
      onManualInput();
    }
  };
  const pointer = e => {
    if (!dispatching && e.isTrusted && current) {
      clear();
      onManualInput();
    }
  };
  doc.addEventListener("click", guardClick, true);
  doc.addEventListener("submit", guardSubmit, true);
  doc.addEventListener("keydown", keyboard, true);
  doc.addEventListener("pointerdown", pointer, true);

  function clear({keepFocus = false} = {}) {
    if (!current) return;
    const state = current;
    current = null;
    run(() => {
      revertWebdState(state.undo);
      for (const [el, prop, value] of state.properties || [])
        el[prop] = value;
      if (state.down) {
        fire(state.target, "pointercancel");
        fire(state.target, "mouseup");
      }
      if (state.hover) leave(state.target);
      if (!keepFocus && state.focus && doc.activeElement === (state.focusTarget || state.target))
        doc.activeElement.blur();
    });
  }
  function apply(tokens, selected) {
    const target = previewTarget(doc, tokens, selected), key = JSON.stringify(tokens);
    if (current?.target === target && current.key === key) return target;
    clear();
    if (!target) return null;
    const names = new Set(tokens.filter(t => t.kind === "pseudo").map(t => t.name));
    const state = current = {target, key, undo: [], properties: [], hover: false, down: false, focus: false};
    run(() => {
      // 속성·클래스 상태도 대상 하나의 가지에만 적용한다.
      state.undo.push(...applyWebdState(doc, tokens.filter(t => t.kind !== "pseudo"), target));
      if (names.has("disabled") && "disabled" in target) {
        state.properties.push([target, "disabled", target.disabled]);
        target.disabled = true;
      }
      if (names.has("checked") && "checked" in target) {
        const group = target.type === "radio" && target.name ?
            [...doc.querySelectorAll("input[type=\"radio\"]")].filter(
                e => e.name === target.name && e.form === target.form) :
            [target];
        for (const el of group)
          state.properties.push([el, "checked", el.checked]);
        target.checked = true;
      }
      const disabled = blocked(target);
      const interactive = ["hover", "active", "focus", "focus-visible", "focus-within"];
      for (const name of names)
        if (!interactive.includes(name)) mark(target, name, state.undo);
      if (disabled && !names.has("hover")) return;
      state.hover = names.has("hover") || names.has("active");
      state.focus = !disabled &&
          (names.has("focus") || names.has("focus-visible") || names.has("focus-within") || names.has("active"));
      if (state.hover) {
        for (const p of parents(target))
          mark(p, "hover", state.undo);
        enter(target);
      }
      if (state.focus) {
        state.focusTarget =
            names.has("focus-within") && !target.matches(CONTROL) ? target.querySelector(CONTROL) || target : target;
        mark(target, "focus", state.undo);
        for (const p of parents(target))
          mark(p, "focus-within", state.undo);
        if (names.has("focus-visible")) mark(target, "focus-visible", state.undo);
      }
      if (names.has("active") && !disabled) {
        for (const p of parents(target))
          mark(p, "active", state.undo);
        state.down = true;
        pointerFocus(target, state.undo);
        const allowed = fire(target, "pointerdown", {buttons: 1});
        if (allowed && fire(target, "mousedown", {buttons: 1})) target.focus({preventScroll: true});
      } else if (state.focus)
        state.focusTarget.focus({preventScroll: true});
    });
    return target;
  }
  function click(selected) {
    const target = previewTarget(doc, [], selected);
    clear();
    if (blocked(target)) return null;
    run(() => {
      const undo = [];
      const focusUndo = [];
      pointerFocus(target, focusUndo);
      current = {target, key: "click", undo: focusUndo, focus: true, hover: false, down: false};
      for (const p of parents(target)) {
        mark(p, "hover", undo);
        mark(p, "active", undo);
      }
      enter(target);
      const allowed = fire(target, "pointerdown", {buttons: 1});
      if (allowed && fire(target, "mousedown", {buttons: 1})) target.focus({preventScroll: true});
      fire(target, "pointerup");
      if (allowed) fire(target, "mouseup");
      revertWebdState(undo);
      fire(target, "click", {detail: 1});
      leave(target);
    });
    return target;
  }
  return {
    apply,
    clear,
    click,
    get target() {
      return current?.target || null;
    },
    get dispatching() {
      return dispatching;
    },
    dispose() {
      clear();
      doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(s => s !== pointerSheet);
      doc.removeEventListener("click", guardClick, true);
      doc.removeEventListener("submit", guardSubmit, true);
      doc.removeEventListener("keydown", keyboard, true);
      doc.removeEventListener("pointerdown", pointer, true);
    }
  };
}
