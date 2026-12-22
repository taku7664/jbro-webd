// settings.mjs — 설정 창: 왼쪽 세로 분류 목록 + 오른쪽 분류 내용. 규칙은 DESIGN.md 5절 대화상자.
// 항목마다 바로 저장되는 설정만 담는다. 그래서 확정 버튼 없이 "닫기"만 둔다.
import {openDialog} from "./feedback.mjs";
import {icon} from "./icons.mjs";

let seq = 0;

/**
 * 설정 창을 연다. 닫히면 끝나는 Promise를 돌려준다.
 *   sections  [{ id, label, icon, render }] — render()는 처음 보일 때 한 번 부르고 노드를 돌려준다.
 *             분류를 오가도 같은 노드를 그대로 두어 입력 중인 값이 남는다.
 *   start     처음 보일 분류 id(없으면 첫 분류)
 *   title     창 제목(기본 "설정")
 */
export function openSettings({sections = [], start = null, title = "설정"} = {}) {
  const id = `ui-settings-${++seq}`;
  const nav = document.createElement("div");
  nav.className = "ui-settings-nav";
  nav.setAttribute("role", "tablist");
  nav.setAttribute("aria-orientation", "vertical");
  nav.setAttribute("aria-label", title);
  const page = document.createElement("div");
  page.className = "ui-settings-page";
  page.setAttribute("role", "tabpanel");
  const rendered = new Map();
  const tabs = sections.map((section) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "ui-tree-item";
    tab.id = `${id}-${section.id}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `${id}-page`);
    tab.dataset.section = section.id;
    if (section.icon) tab.append(icon(section.icon));
    tab.append(section.label);
    tab.addEventListener("click", () => show(section.id));
    return tab;
  });
  page.id = `${id}-page`;
  nav.append(...tabs);

  function show(sectionId) {
    const section = sections.find((s) => s.id === sectionId) || sections[0];
    if (!section) return;
    for (const tab of tabs) {
      const on = tab.dataset.section === section.id;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    page.setAttribute("aria-labelledby", `${id}-${section.id}`);
    if (!rendered.has(section.id)) rendered.set(section.id, section.render());
    page.replaceChildren(rendered.get(section.id));
    page.scrollTop = 0;
  }

  // 세로 목록이라 위·아래 화살표로 옮긴다. 옮기면 바로 그 분류가 보인다.
  nav.addEventListener("keydown", (event) => {
    const index = tabs.indexOf(event.target);
    if (index < 0) return;
    const next = {
      ArrowUp: (index + tabs.length - 1) % tabs.length,
      ArrowDown: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    show(tabs[next].dataset.section);
    tabs[next].focus();
  });

  show(start);
  return openDialog({
    title,
    size: "lg",
    className: "ui-settings",
    id,
    body: [nav, page],
    setup: ({buttons}) => {
      for (const b of buttons)
        b.autofocus = false;
      const current = tabs.find((t) => t.getAttribute("aria-selected") === "true");
      if (current) current.autofocus = true;
    },
  });
}
