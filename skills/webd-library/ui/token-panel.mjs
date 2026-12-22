// token-panel.mjs — 토큰 탭: 라이브러리 토큰을 타입별 칩으로 보이고, 칩을 누르면 고른 요소의 맞는 속성에 적는다.
// 값 고치기·이름 바꾸기·지우기는 관리 화면(token-table.mjs)에서 한다. 아래 "정리"에는 토큰 밖 값·문서 토큰·토큰 뽑기를 둔다.
import {icon} from "/kit/icons.mjs";
import {searchField} from "/kit/form-fields.mjs";
import {emptyState, openMenu, studioElement as el, studioIconButton} from "/kit/studio-ui.mjs";
import {fitsProperty, tokenTypesFor} from "/tools/tokens/scope.mjs";
import {GROUPS} from "./token-table.mjs";
import {APPLY_LABELS, propertiesFor} from "./style-props.mjs";

/**
 * @param {{pane: HTMLElement, tokens: () => object[]|null, project: () => boolean, apply: (name: string, value: string) => boolean,
 *   selected: () => boolean, openTable: () => void, start: () => void, flash: (text: string) => void, cleanup: HTMLElement[]}} context
 *   tokens: 라이브러리 토큰 목록(S.tokens.list), apply: 고른 요소에 속성 값 적기, cleanup: "정리" 아래 둘 요소
 * @returns {{render: () => void}}
 */
export function createTokenPanel({pane, tokens, project, apply, selected, openTable, start, flash, cleanup}) {
  let query = "";
  const search = searchField("토큰 찾기");
  search.input.addEventListener("input", () => {
    query = search.input.value.trim().toLowerCase();
    draw();
  });
  const tools =
      el("div", {class: "tk-tools"}, search.root,
         studioIconButton(icon("token"), "토큰 관리 화면 열기", openTable, {class: "ui-icon-quiet tk-open-table"}));
  const body = el("div", {class: "tk-chips"});
  const tidy =
      el("section", {class: "tk-tidy", "aria-label": "정리"}, el("h3", {class: "tk-tidy-title", text: "정리"}),
         ...cleanup);
  pane.replaceChildren(tools, body, tidy);

  function pick(token, chip) {
    if (!selected()) return flash("토큰을 적을 요소를 먼저 고르세요.");
    const names = propertiesFor(token, {tokenTypesFor, fitsProperty});
    if (!names.length) return flash("이 토큰을 적을 속성이 없어요.");
    openMenu(
        names.map(
            name => ({label: APPLY_LABELS[name] ?? name, key: name, run: () => apply(name, `var(${token.name})`)})),
        {anchor: chip}, {label: `${token.name} 적기`});
  }

  function chip(token) {
    const parts = [];
    if (token.type === "color")
      parts.push(el("span", {class: "tk-swatch", style: `--tk-color:${token.css ?? "transparent"}`}));
    parts.push(el("span", {class: "tk-chip-name", text: token.path ?? token.name.replace(/^--/, "")}));
    if (token.type !== "color" && token.type !== "fontFamily" && token.css)
      parts.push(el("span", {class: "tk-chip-value", text: token.css}));
    return el(
        "button", {
          type: "button",
          class: "tk-chip",
          disabled: token.problem ? "" : null,
          "data-tip": token.problem ?? `${token.name}\n${token.css ?? ""}`,
          "aria-label": `${token.path ?? token.name} 적기`,
          onclick: event => pick(token, event.currentTarget)
        },
        ...parts);
  }

  function draw() {
    const list = tokens() ?? [];
    tools.hidden = !list.length;
    if (!project()) return body.replaceChildren(emptyState(icon("token"), "라이브러리 안 문서에서 토큰을 쓸 수 있어요."));
    if (!list.length)
      return body.replaceChildren(emptyState(
          icon("token"), "라이브러리 토큰이 없어요.",
          {actions: [el("button", {type: "button", class: "ui-primary", onclick: start}, "시작 토큰 만들기")]}));
    const shown = list.filter(token => !query || (token.path ?? token.name).toLowerCase().includes(query));
    // 의미 토큰(별칭: color.text 등)을 먼저 보이고, 원시 값(palette.*)은 접어 둔다. 찾는 중이면 모두 펼친다.
    const groups = GROUPS
                       .map(([type, label]) => {
                         const items = shown.filter(token => token.type === type);
                         if (!items.length) return null;
                         const meaning = items.filter(token => token.alias), raw = items.filter(token => !token.alias);
                         const parts = [];
                         if (meaning.length) parts.push(el("div", {class: "tk-chip-list"}, ...meaning.map(chip)));
                         if (raw.length && meaning.length && !query)
                           parts.push(el(
                               "details", {class: "ui-disclosure tk-raw"},
                               el("summary", {}, "원시 값 ", el("span", {class: "ui-badge", text: String(raw.length)})),
                               el("div", {class: "tk-chip-list"}, ...raw.map(chip))));
                         else if (raw.length)
                           parts.push(el("div", {class: "tk-chip-list"}, ...raw.map(chip)));
                         return el(
                             "section", {class: "tk-chip-group", "aria-label": label},
                             el("h3", {class: "tk-chip-title", text: label}), ...parts);
                       })
                       .filter(Boolean);
    body.replaceChildren(...(groups.length ? groups : [emptyState(icon("search"), "찾는 토큰이 없어요.")]));
  }

  return {render: draw};
}
