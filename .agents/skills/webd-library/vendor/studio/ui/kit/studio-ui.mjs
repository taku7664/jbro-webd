// 서버 편집기와 파일로 여는 목록에서 함께 쓰는 DOM 컨트롤.
export function studioElement(tag, attrs = {}, ...children) {
  const node = (attrs.ownerDocument ?? document).createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === "ownerDocument" || value == null || value === false) continue;
    if (name === "text")
      node.textContent = value;
    else if (name.startsWith("on"))
      node.addEventListener(name.slice(2), value);
    else
      node.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children)
    if (child != null) node.append(child);
  return node;
}

// 손잡이와 빈 배경은 같은 드래그 영역이고 내부 버튼은 각자의 동작을 유지한다.
export function attachDragHandle(surface, glyph, tip, onStart) {
  surface.classList.add("ui-drag-surface");
  surface.prepend(studioElement("span", {class: "ui-drag-handle", "data-tip": tip}, glyph));
  surface.addEventListener("pointerdown", event => {
    if (!event.target.closest("button")) onStart(event);
  });
}

export function studioIconButton(glyph, label, action, attrs = {}) {
  const {class: variant = "", ...options} = attrs;
  return studioElement(
      "button", {
        type: "button",
        ownerDocument: glyph?.ownerDocument,
        class: "ui-icon-button " + variant,
        "aria-label": label,
        "data-tip": label,
        onclick: action,
        ...options
      },
      glyph);
}

export function addSearchClear(input, glyph) {
  input.classList.add("ui-search-input");
  const clear = studioIconButton(glyph, "검색어 지우기", () => {
    input.value = "";
    input.dispatchEvent(new Event("input", {bubbles: true}));
    input.focus();
  }, {class: "ui-icon-quiet ui-search-clear"});
  input.after(clear);
  return clear;
}

export function stepControlFocus(event, controls, axis) {
  const index = controls.indexOf(event.target.closest("button"));
  if (index < 0 || !controls.length) return null;
  const previous = axis === "vertical" ? "ArrowUp" : "ArrowLeft";
  const next = axis === "vertical" ? "ArrowDown" : "ArrowRight";
  let destination;
  if (event.key === previous)
    destination = (index + controls.length - 1) % controls.length;
  else if (event.key === next)
    destination = (index + 1) % controls.length;
  else if (event.key === "Home")
    destination = 0;
  else if (event.key === "End")
    destination = controls.length - 1;
  else
    return null;
  event.preventDefault();
  event.stopPropagation();
  controls[destination].focus();
  return controls[destination];
}

export function radioChoiceGroup(label, className, choices, value, change, afterSelect) {
  const group = studioElement("div", {class: `ui-choice-group ${className}`, role: "radiogroup", "aria-label": label});
  for (const choice of choices) {
    const checked = choice.value === value;
    // 글자 없이 아이콘만 있는 칸은 정사각형(.ui-segment-icon). 글자는 문자열로 들어오므로 요소가 아이콘뿐인지만 본다.
    const isIcon = (c) => c instanceof Element && c.classList.contains("ic");
    const iconOnly = choice.content.some(isIcon) && choice.content.every((c) => c == null || isIcon(c));
    const button = studioElement(
        "button", {
          ...choice.attrs,
          class: [choice.attrs?.class, iconOnly && "ui-segment-icon"].filter(Boolean).join(" ") || null,
          type: "button",
          role: "radio",
          "aria-label": choice.label,
          "aria-checked": String(checked),
          tabindex: checked ? 0 : -1
        },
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
    const next = stepControlFocus(event, [...group.querySelectorAll("[role=\"radio\"]:not(:disabled)")], "horizontal");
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
    dialog =
        el("dialog", {id: "help", class: "ui-help ui-dialog", "aria-labelledby": "help-title"},
           el("h2", {id: "help-title"}, glyph("info"), "단축키"),
           el("dl", {},
              ...[...byAction].map(
                  ([action, keys]) =>
                      el("div", {class: "ui-shortcut"}, el("dt", {text: action}),
                         el("dd", {}, ...[...keys].map(key => el("kbd", {text: key})))))),
           el("form", {method: "dialog"}, el("button", {class: "ui-control", text: "닫기"})));
    document.body.append(dialog);
  }
  dialog.showModal();
}

/**
 * 빈 상태(.ui-empty): 아이콘 · 왜 비었는지 한 문장 · 동작 버튼 1~2개.
 * @param {Node} glyph 아이콘 노드(icon("inbox") 등)
 * @param {string} title 한 문장
 * @param {{actions?: Node|Node[], detail?: string, extra?: Node[], tag?: string, className?: string}} [options]
 *   extra는 문장과 버튼 사이에 둘 작은 표시(.ui-badge 등). tag는 목록 안이면 "li".
 * @returns {HTMLElement}
 */
export function emptyState(glyph, title, {actions = [], detail = null, extra = [], tag = "div", className = ""} = {}) {
  const buttons = [actions].flat().filter(Boolean);
  return studioElement(
      tag, {class: ["ui-empty", className].filter(Boolean).join(" ")}, glyph, studioElement("strong", {text: title}),
      detail ? studioElement("p", {text: detail}) : null, ...extra,
      buttons.length ? studioElement("div", {}, ...buttons) : null);
}

export function menuPanel(label, variant = "") {
  return studioElement("div", {class: "mb-menu " + variant, role: "menu", "aria-label": label});
}

export function menuItem({label, glyph, key, checked, radio, disabled, tip, toggle, className = ""}) {
  const hasCheck = typeof checked === "boolean";
  const item = studioElement(
      "button", {
        type: "button",
        class: "mb-item " + className,
        role: hasCheck ? (radio ? "menuitemradio" : "menuitemcheckbox") : "menuitem",
        "aria-checked": hasCheck ? String(checked) : null,
        disabled,
        "data-tip": tip,
        // 이름은 항목 글자만. 단축키는 이름에 붙지 않게 aria-keyshortcuts로 따로 알린다.
        "aria-label": label,
        "aria-keyshortcuts": key ? key.replace(/Ctrl/g, "Control") : null
      },
      studioElement("span", {class: "mb-ic"}, glyph), studioElement("span", {class: "mb-label", text: label}),
      studioElement("kbd", {class: "mb-key", text: key || ""}));
  if (toggle) {
    item.classList.add("mb-toggle");
    item.append(studioElement("span", {class: "ui-switch", "aria-hidden": "true"}));
  }
  return item;
}

// 메뉴 항목: { id?, label, icon?, key?, tip?, disabled?, checked?, toggle?, danger?, hidden?, run?, sub?: 항목[] | () => 항목[] }, null은 구분선.
// 숨긴 항목을 빼고, 맨 앞·맨 뒤·연달아 오는 구분선을 없앤다.
export function tidyMenuItems(items) {
  const out = [];
  for (const item of items || []) {
    if (item?.hidden) continue;
    if (item || out.at(-1)) out.push(item || null);
  }
  while (out.length && !out.at(-1))
    out.pop();
  return out;
}

/**
 * 메뉴 한 장(메뉴 바·오른쪽 클릭·더보기가 같이 쓴다). 하위 메뉴는 body에 따로 붙는다.
 * close(reason): 항목 실행("run")·Esc("escape")·Tab("tab") 때 부른다. exit(방향): 맨 위 단계에서 ←(-1)·→(1).
 * heading: 항목 위에 두는 머리말 요소(고를 수 없다). 오른쪽 클릭 대상 이름·상태를 보일 때 쓴다.
 * 반환: { panel, contains(노드), focusFirst(), dispose() }
 */
export function renderMenu(
    items,
    {label = null, icon = () => null, className = "", level = 0, close = () => {}, exit = null, heading = null} = {}) {
  const read = () => tidyMenuItems(typeof items === "function" ? items() : items);
  const panel = menuPanel(label, [className, level ? "is-sub" : ""].filter(Boolean).join(" "));
  if (heading) panel.append(heading);
  const enabled = () => [...panel.querySelectorAll(":scope > .mb-item:not(:disabled)")];
  // 하위 메뉴는 항목에 120ms 머문 뒤 열고, 다른 항목으로 옮겨 120ms 지나면 닫는다. 두 예약은 따로 둔다.
  let child = null, opening = 0, closing = 0;
  const cancelOpen = () => {
    clearTimeout(opening);
    opening = 0;
  };
  const cancelClose = () => {
    clearTimeout(closing);
    closing = 0;
  };
  function closeChild(focusOwner) {
    cancelOpen();
    cancelClose();
    if (!child) return;
    const {menu, owner} = child;
    child = null;
    owner.setAttribute("aria-expanded", "false");
    menu.dispose();
    if (focusOwner) owner.focus({preventScroll: true});
  }
  function openChild(item, owner, focus) {
    cancelOpen();
    cancelClose();
    if (child?.owner === owner) {
      if (focus) child.menu.focusFirst();
      return;
    }
    closeChild(false);
    const menu = renderMenu(item.sub, {icon, className, level: level + 1, close, exit: () => closeChild(true)});
    document.body.append(menu.panel);
    // 하위 메뉴로 가는 길에 다른 항목을 잠깐 지나도, 하위 메뉴에 들어가면 닫기 예약을 지운다.
    menu.panel.addEventListener("pointerenter", cancelClose);
    const r = owner.getBoundingClientRect(), box = menu.panel.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(menu.panel).paddingTop) + menu.panel.clientTop;
    const left = r.right + box.width + 4 > innerWidth ? r.left - box.width : r.right;
    menu.panel.style.left = Math.max(4, left) + "px";
    menu.panel.style.top = Math.max(4, Math.min(r.top - inset, innerHeight - box.height - 4)) + "px";
    owner.setAttribute("aria-expanded", "true");
    child = {menu, owner};
    if (focus) menu.focusFirst();
  }
  const list = read();
  for (const item of list) {
    if (!item) {
      panel.append(studioElement("div", {class: "mb-sep", role: "separator"}));
      continue;
    }
    const sub = Boolean(item.sub);
    // 아이콘 없이 체크만 있는 항목도 상태가 보이게 체크 표시를 그린다.
    const glyph =
        item.icon ? icon(item.icon) : item.glyph ?? (item.checked === true && !item.toggle ? icon("check") : null);
    const entry = menuItem({
      ...item,
      glyph,
      key: sub ? "" : item.key,
      className: [item.danger ? "ui-danger" : "", item.className || ""].filter(Boolean).join(" ")
    });
    // 마우스가 지나간 항목이 곧 키보드 위치다. 두 항목이 함께 칠해지지 않는다.
    entry.addEventListener("pointermove", () => {
      if (!entry.disabled && document.activeElement !== entry) entry.focus({preventScroll: true});
    });
    if (sub) {
      // 꺼진 하위 메뉴도 화살표는 남겨 하위 메뉴라는 것을 보여 준다.
      const arrow = icon("chevron-right");
      if (arrow) {
        arrow.classList.add("mb-arrow");
        arrow.setAttribute("aria-hidden", "true");
        entry.append(arrow);
      }
    }
    if (sub && !item.disabled) {
      entry.setAttribute("aria-haspopup", "menu");
      entry.setAttribute("aria-expanded", "false");
      entry.addEventListener("pointerenter", () => {
        cancelOpen();
        if (child?.owner === entry) {
          cancelClose();
          return;
        }
        // 머무는 동안에만 연다. 그 전에 항목이나 메뉴를 벗어나면 pointerleave가 예약을 지운다.
        opening = setTimeout(() => {
          opening = 0;
          if (entry.isConnected && entry.matches(":hover")) openChild(item, entry, false);
        }, 120);
      });
      entry.addEventListener("pointerleave", cancelOpen);
      entry.addEventListener("click", () => openChild(item, entry, true));
      entry._openSub = () => openChild(item, entry, true);
    } else {
      entry.addEventListener("pointerenter", () => {
        cancelOpen();
        if (child && !closing)
          closing = setTimeout(() => {
            closing = 0;
            closeChild(false);
          }, 120);
      });
      entry.addEventListener("click", () => {
        if (!item.toggle) close("run");
        item.run?.();
        if (item.toggle) {
          const now = read().find(next => next && (next.id ?? next.label) === (item.id ?? item.label));
          if (now) entry.setAttribute("aria-checked", String(Boolean(now.checked)));
        }
      });
    }
    panel.append(entry);
  }
  // 메뉴 위에서 오른쪽 클릭하거나, 키로 연 메뉴에 브라우저가 뒤이어 contextmenu를 보내도 브라우저 메뉴를 겹쳐 띄우지 않는다.
  panel.addEventListener("contextmenu", event => event.preventDefault());
  let typed = "", typedAt = 0;
  panel.addEventListener("keydown", event => {
    if (stepControlFocus(event, enabled(), "vertical")) return;
    event.stopPropagation();
    const active = document.activeElement;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      if (active?._openSub && panel.contains(active))
        active._openSub();
      else if (!level)
        exit?.(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (level)
        exit?.();
      else
        exit?.(-1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (level)
        exit?.();
      else
        close("escape");
    } else if (event.key === "Tab") {
      // 기본 이동은 막지 않는다. 닫으면서 포커스를 연 요소로 돌려 두면, 브라우저가 거기서 다음·이전 컨트롤로 옮긴다.
      close("tab");
    } else if (event.key.length === 1 && /\S/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // 첫 글자로 항목 찾기. 잠깐 안에 이어 치면 앞 글자까지 맞춘다.
      typed = (event.timeStamp - typedAt < 700 ? typed : "") + event.key.toLowerCase();
      typedAt = event.timeStamp;
      const items = enabled(), from = items.indexOf(active);
      const order =
          [...items.slice(from + (typed.length > 1 ? 0 : 1)), ...items.slice(0, from + (typed.length > 1 ? 0 : 1))];
      order.find(entry => (entry.getAttribute("aria-label") || "").toLowerCase().startsWith(typed))?.focus();
    }
  });
  const menu = {
    panel,
    contains: node => panel.contains(node) || Boolean(child?.menu.contains(node)),
    focusFirst: () => (enabled()[0] || panel).focus({preventScroll: true}),
    dispose() {
      closeChild(false);
      cancelOpen();
      panel.remove();
    },
  };
  return menu;
}

let closeActivePopup;
export function openStudioPopup(panel, {anchor, x, y, onClose, restoreFocus, owns}) {
  closeActivePopup?.();
  const events = new AbortController();
  let closed = false;
  function close(restore = false) {
    if (closed) return;
    closed = true;
    events.abort();
    panel.remove();
    closeActivePopup = undefined;
    onClose?.();
    if (restore) {
      if (restoreFocus)
        restoreFocus();
      else
        anchor?.focus({preventScroll: true});
    }
  }
  closeActivePopup = close;
  document.body.append(panel);
  const w = panel.offsetWidth, h = panel.offsetHeight;
  let left, top;
  if (anchor) {
    const rect = anchor.getBoundingClientRect();
    left = rect.right - w;
    top = rect.bottom + 6 + h > innerHeight ? rect.top - 6 - h : rect.bottom + 6;
  } else {
    // 커서 자리에서 열고, 모자라면 커서 반대쪽으로 뒤집는다(커서를 덮지 않는다).
    left = x + w + 4 > innerWidth && x - w >= 4 ? x - w : x;
    top = y + h + 4 > innerHeight && y - h >= 4 ? y - h : y;
  }
  panel.style.left = Math.max(4, Math.min(innerWidth - w - 4, left)) + "px";
  panel.style.top = Math.max(4, Math.min(innerHeight - h - 4, top)) + "px";
  const items = () => [...panel.querySelectorAll(".mb-item:not(:disabled)")];
  panel.tabIndex = -1;
  (items()[0] || panel).focus({preventScroll: true});
  panel.addEventListener("keydown", event => {
    if (event.defaultPrevented) return;  // renderMenu가 이미 처리했다
    if (stepControlFocus(event, items(), "vertical")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Tab")
      close(true);
    event.stopPropagation();
  });
  const inside = node => panel.contains(node) || Boolean(owns?.(node));
  window.addEventListener("pointerdown", event => {
    if (!inside(event.target)) close();
  }, {capture: true, signal: events.signal});
  for (const type of ["resize", "blur"])
    window.addEventListener(type, () => close(), {signal: events.signal});
  return close;
}

/**
 * 항목 배열로 메뉴를 띄운다. at: { x, y }(커서 자리) 또는 { anchor }(버튼 아래).
 * 보일 항목이 없으면 열지 않고 null을 돌려준다. 열었으면 닫는 함수를 돌려준다.
 */
export function openMenu(
    items, at, {label = null, icon = () => null, className = "", heading = null, onClose, restoreFocus} = {}) {
  let close = () => {};
  const menu = renderMenu(items, {label, icon, className, heading, close: () => close(true)});
  if (!menu.panel.querySelector(".mb-item")) return null;
  close = openStudioPopup(menu.panel, {
    ...at,
    restoreFocus,
    owns: menu.contains,
    onClose() {
      menu.dispose();
      onClose?.();
    }
  });
  return close;
}
