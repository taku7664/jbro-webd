import {renderMenu} from "./studio-ui.mjs";
// menubar.mjs — 목록 화면과 편집기가 같이 쓰는 메뉴 바(파일·편집·보기…). 공용 항목과 키보드 탐색은 studio-ui.mjs에 둔다.
//
// menus: [{ label, items: () => 항목[] }]  — 메뉴를 열 때마다 items()를 불러 지금 상태(활성·체크)를 반영한다.
// 항목: { label, icon?, key?(단축키 글자), tip?(툴팁), disabled?, checked?(현재 상태), toggle?(독립 스위치), danger?, hidden?, run?(), sub?: () => 항목[] }
//       null은 구분선. 항목을 그리고 키보드로 다루는 일은 studio-ui.mjs의 renderMenu가 맡는다(오른쪽 클릭 메뉴와 같은 모양).
// 키보드: F10 또는 Alt 한 번 → 메뉴 바, ←→ 메뉴 이동, ↓·Enter 열기, ↑↓ 항목, → 하위 메뉴, ←·Esc 닫기.

export function createMenubar(root, menus, {icon = () => null} = {}) {
  root.classList.add("mb");
  root.setAttribute("role", "menubar");
  let open = null;  // { index, menu }
  let tops = [];
  // setMenus로 바꿔 끼울 수 있다(통합 화면이 지금 문서 도구의 메뉴를 합칠 때)
  function build(next) {
    menus = next;
    for (const top of tops)
      top.remove();
    tops = menus.map((m, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mb-top";
      b.textContent = m.label;
      b.setAttribute("role", "menuitem");
      b.setAttribute("aria-haspopup", "menu");
      b.setAttribute("aria-expanded", "false");
      b.tabIndex = i === 0 ? 0 : -1;
      b.addEventListener("click", () => (open?.index === i ? close(true) : show(i, false)));
      b.addEventListener("pointerenter", () => {
        if (open && open.index !== i) show(i, false);
      });
      b.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          move(i, e.key === "ArrowRight" ? 1 : -1, Boolean(open));
        } else if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          show(i, true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          close(true);
          b.blur();
        }
      });
      root.append(b);
      return b;
    });
  }
  build(menus);

  function move(i, d, keepOpen) {
    const j = (i + d + tops.length) % tops.length;
    tops.forEach((t, k) => { t.tabIndex = k === j ? 0 : -1; });
    if (keepOpen)
      show(j, true);
    else
      tops[j].focus();
  }

  function show(i, focus) {
    close(false);
    const menu =
        renderMenu(menus[i].items, {icon, close: reason => close(reason !== "run"), exit: d => move(i, d, true)});
    const panel = menu.panel;
    document.body.append(panel);
    const r = tops[i].getBoundingClientRect(), pr = panel.getBoundingClientRect();
    panel.style.left = Math.max(4, Math.min(r.left, innerWidth - pr.width - 4)) + "px";
    panel.style.top = r.bottom + 2 + "px";
    panel.style.maxHeight = Math.max(40, innerHeight - r.bottom - 6) + "px";
    tops[i].setAttribute("aria-expanded", "true");
    tops[i].classList.add("is-open");
    tops.forEach((t, k) => { t.tabIndex = k === i ? 0 : -1; });
    open = {index: i, menu};
    if (focus) menu.focusFirst();
  }
  function close(focusTop) {
    if (!open) return;
    const i = open.index;
    open.menu.dispose();
    tops[i].setAttribute("aria-expanded", "false");
    tops[i].classList.remove("is-open");
    open = null;
    if (focusTop) tops[i].focus();
  }

  addEventListener("pointerdown", (e) => {
    if (!open) return;
    if (root.contains(e.target) || open.menu.contains(e.target)) return;
    close(false);
  }, true);
  addEventListener("resize", () => close(false));
  addEventListener("blur", () => close(false));
  // F10, 또는 Alt만 눌렀다 떼면 메뉴 바로
  let altAlone = false;
  addEventListener("keydown", (e) => {
    altAlone = e.key === "Alt" && !e.ctrlKey && !e.shiftKey && !e.metaKey;
    if (e.key === "F10" && !e.shiftKey) {
      e.preventDefault();
      tops[0].focus();
    }
  }, true);
  addEventListener("keyup", (e) => {
    if (e.key === "Alt" && altAlone) {
      e.preventDefault();
      if (document.activeElement && root.contains(document.activeElement))
        document.activeElement.blur();
      else
        tops[0].focus();
    }
    altAlone = false;
  }, true);
  /** 메뉴 목록을 바꾼다. 같은 이름 줄이면 다시 만들지 않는다(포커스 유지). */
  function setMenus(next) {
    if (next.length === menus.length && next.every((m, i) => m.label === menus[i].label)) {
      menus = next;
      return;
    }
    close(false);
    build(next);
  }
  return {close, isOpen: () => Boolean(open), setMenus};
}
