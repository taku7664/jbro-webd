// hardcode-panel.mjs — 토큰 탭 위쪽 "토큰 밖 값"과 "문서 토큰".
// 토큰 밖 값: 이 문서 CSS에서 토큰이 아닌 값을 찾아 같은 값은 한 번에, 가까운 값은 전후를 보고 하나씩 var(--토큰)으로
// 바꾼다. 일부러 쓴 값은 프로젝트 허용 값(WebD/tokens/webd.lint.json)에 더한다.
// 문서 토큰: 문서 :root 변수 중 라이브러리 토큰과 같은 것은 지우고, 프로젝트에 없는 것은 라이브러리 토큰으로 옮긴다.
// 문서 원문을 바꾸는 동작은 한 번이 되돌리기 한 칸이다. CLI tokens lint·fix·allow·adopt와 같은 hardcode.mjs + lint.mjs를 쓴다.
import {toast} from "/kit/feedback.mjs";
import {icon} from "/kit/icons.mjs";
import {studioElement as el, studioIconButton} from "/kit/studio-ui.mjs";
import * as lint from "/tools/tokens/lint.mjs";
import {findHardcoded, findLocalTokens, removeLocalTokens, replaceHardcoded} from "./hardcode.mjs";

const MATCH = {
  exact: "같은 값",
  near: "가까운 값",
  none: "토큰 없음"
};
const LOCAL = {
  duplicate: "라이브러리와 같음",
  move: "라이브러리에 없음",
  differs: "라이브러리와 다름"
};
const ORDER = {
  exact: 0,
  near: 1,
  none: 2
};
const quiet = {
  class: "ui-icon-quiet ui-icon-compact"
};

const swatch = color => el("span", {class: "tk-swatch hc-swatch", style: `--tk-color:${color}`});

/**
 * @param {{styles: () => string[], tokens: () => {list: object[], allow: string[]}|null,
 *          apply: (next: string[], kind: string, count: number) => void,
 *          api: (path: string, opt?: object) => Promise<Response>}} doc
 *   tokens: 라이브러리 토큰 후보와 허용 값(없으면 null), apply: 바꾼 원문을 되돌리기 한 칸으로 반영
 * @returns {{root: HTMLElement, render: () => void}}
 */
export function createHardcodePanel(doc) {
  const root = el("div", {class: "hc"});
  const hard = el("details", {class: "ui-disclosure tk-group", open: true});
  const local = el("details", {class: "ui-disclosure tk-group", open: true});
  root.append(local, hard);
  let frame = 0;

  async function call(path, body) {
    const r = await doc.api(path, body === undefined ? {} : {method: "POST", body: JSON.stringify(body)});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `요청 실패(${r.status})`);
    return data;
  }
  const failed = error => toast(error.message);

  function replace(hits) {
    if (hits.length) doc.apply(replaceHardcoded(doc.styles(), hits), "token-replace", hits.length);
  }
  async function allow(hit) {
    try {
      await call("/lint-allow", {value: `${hit.property}: ${hit.text}`});
      toast(`${hit.property}: ${hit.text}을(를) 허용 값에 더했어요`);
    } catch (error) {
      failed(error);
    }
  }
  async function adopt(items) {
    try {
      for (const item of items.filter(item => item.kind === "move")) {
        const {stamp} = await call("/token-table");
        await call("/token-edit", {action: "add", stamp, path: item.path, type: item.type, text: item.text});
      }
      doc.apply(removeLocalTokens(doc.styles(), items), "token-adopt", items.length);
    } catch (error) {
      failed(error);
    }
  }

  function hardRow(hit) {
    const target = hit.candidates[0];
    const after = target ? [hit.type === "color" ? swatch(target.css) : null, el("code", {text: target.name})] : [];
    const action = target ?
        studioIconButton(icon("check"), `${target.name}(으)로 바꾸기`, () => replace([hit]), quiet) :
        studioIconButton(icon("eye-off"), "허용 값에 더하기", () => allow(hit), quiet);
    const varies = target?.varies && target.distance === 0;
    return el(
        "li", {class: "hc-row", "data-match": hit.match},
        el("div", {class: "hc-where", "data-tip": `${hit.selector}\n${hit.line}행`}, el("code", {text: hit.selector})),
        el("div", {class: "hc-change"}, hit.type === "color" ? swatch(hit.text) : null,
           el("code", {text: `${hit.property}: ${hit.text}`}),
           target ? el("span", {class: "hc-arrow", text: "→"}) : null, ...after, el("span", {
             class: "hc-match",
             "data-tip": varies ? "모드마다 달라요\n이 토큰은 다크 등 다른 모드에서 값이 달라 그 화면이 바뀌어요." :
                                  null,
             text: varies ? "모드마다 달라요" : MATCH[hit.match]
           }),
           action));
  }

  function localRow(item) {
    const action = item.kind === "duplicate" ?
        studioIconButton(icon("trash"), "지우기(라이브러리 토큰과 같은 값)", () => adopt([item]), quiet) :
        item.kind === "move" ?
        studioIconButton(icon("folder-move"), `라이브러리 토큰 ${item.path}(으)로 옮기기`, () => adopt([item]), quiet) :
        null;
    return el(
        "li", {class: "hc-row", "data-match": item.kind === "differs" ? "near" : "exact"},
        el("div", {class: "hc-change"}, item.type === "color" ? swatch(item.value) : null,
           el("code", {text: `${item.name}: ${item.value}`}), el("span", {
             class: "hc-match",
             "data-tip": item.kind === "differs" ? "문서 값이 라이브러리 토큰을 덮어써요." : null,
             text: LOCAL[item.kind]
           }),
           action));
  }

  function draw() {
    frame = 0;
    const tokens = doc.tokens();
    root.hidden = !tokens;
    if (!tokens) return;
    const styles = doc.styles();
    const found = findHardcoded(styles, tokens.list, lint, {allow: tokens.allow});
    found.sort((a, b) => ORDER[a.match] - ORDER[b.match] || a.block - b.block || a.start - b.start);
    const exact = found.filter(hit => hit.match === "exact");
    hard.replaceChildren(
        el("summary", {}, "토큰 밖 값", " ", el("span", {class: "ui-badge"}, String(found.length))),
        el("div", {class: "hc-tools"},
           el("span", {text: `같은 값 ${exact.length} · 가까운 값 ${found.filter(h => h.match === "near").length}`}),
           exact.length ?
               studioIconButton(icon("wand"), `같은 값 ${exact.length}개 모두 토큰으로`, () => replace(exact), quiet) :
               null),
        found.length ? el("ul", {class: "hc-list"}, ...found.map(hardRow)) :
                       el("p", {class: "tk-empty", text: "모든 값이 토큰을 써요"}));
    const own = findLocalTokens(styles, tokens.list, lint);
    const tidy = own.filter(item => item.kind !== "differs");
    local.hidden = !own.length;
    local.replaceChildren(
        el("summary", {}, "문서 토큰", " ", el("span", {class: "ui-badge"}, String(own.length))),
        el("div", {class: "hc-tools"}, el("span", {text: ":root 변수"}),
           tidy.length ?
               studioIconButton(icon("wand"), `${tidy.length}개 라이브러리 토큰으로 정리`, () => adopt(tidy), quiet) :
               null),
        el("ul", {class: "hc-list"}, ...own.map(localRow)));
  }

  return {
    root,
    render() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
  };
}
