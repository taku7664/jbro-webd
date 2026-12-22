import {bindContextMenu} from "./context-menu.mjs";

// 탭 버튼은 호출자가 소유한다. 그룹을 옮겨도 기존 툴팁·배지·이벤트는 유지한다.
// menu(탭, 이벤트) → 항목[]: 탭 오른쪽 클릭·메뉴 키·Shift+F10 메뉴. 보통 composeMenu(메뉴 이름, 기본 항목, 맥락)를 돌려준다.
// 메뉴를 열어도 탭을 고르지 않는다. 반환: 메뉴를 떼는 함수(없으면 빈 함수).
export function setupTabStrip(strip, label, activate, {menu = null} = {}) {
  strip.classList.add("tabs", "ui-tab-strip");
  strip.setAttribute("role", "tablist");
  strip.setAttribute("aria-label", label);
  strip.addEventListener("keydown", (event) => {
    const tab = event.target.closest("[role=\"tab\"]");
    if (!tab) return;
    const tabs = [...strip.querySelectorAll("[role=\"tab\"]")];
    const index = tabs.indexOf(tab);
    const next = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    activate(tabs[next].dataset.panel);
    tabs[next].focus({preventScroll: true});
    tabs[next].scrollIntoView({block: "nearest", inline: "nearest"});
  });
  strip.addEventListener(
      "wheel",
      (event) => {
        if (event.ctrlKey || event.shiftKey || !event.deltaY || event.deltaX) return;
        const start = strip.scrollLeft;
        strip.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : 1);
        if (start !== strip.scrollLeft) event.preventDefault();
      },
      {passive: false},
  );
  return menu ? bindContextMenu(strip, "[role=\"tab\"]", menu, {label: tab => tab.textContent.trim()}) : () => {};
}
