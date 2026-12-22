// layout-section.mjs — 스타일 탭 위쪽 "레이아웃": 고른 요소의 배치를 오토 레이아웃처럼 고른다(없음·가로·세로·격자,
// 정렬·배분·간격·줄바꿈·열 수). 값은 그 요소만 걸리는 규칙에 적는다. 지금 미리보기 폭에서 이 속성을 정하는 규칙이
// 그 요소 전용이면(@media 안 포함) 그 규칙을, 아니면 상태 없는 전용 규칙을, 그것도 없으면 클래스·id로 새 규칙을 만든다.
// 바꾸기 한 번이 되돌리기 한 칸이다. 격자 선은 gridLines로 계산해 캔버스 위에 그린다.
import {field, selectInput} from "/kit/form-fields.mjs";
import {icon} from "/kit/icons.mjs";
import {radioChoiceGroup, studioElement as el} from "/kit/studio-ui.mjs";
import {parseCss, setDecl, splitSelectors} from "./css-model.mjs";
import {applyEdits} from "./element-css.mjs";
import {matchableSelector} from "./structure.mjs";
import {layoutOf, modeDecls} from "./layout-model.mjs";
import {shorthandsOf} from "./style-props.mjs";

export const MODES = [
  {value: "none", label: "배치 없음", glyph: "clear"}, {value: "row", label: "가로로 쌓기", glyph: "distribute-x"},
  {value: "column", label: "세로로 쌓기", glyph: "distribute-y"}, {value: "grid", label: "격자", glyph: "grid"}
];
const ALIGN = [
  ["stretch", "늘이기"], ["flex-start", "시작"], ["center", "가운데"], ["flex-end", "끝"], ["baseline", "글자 기준선"]
];
const JUSTIFY = [
  ["flex-start", "시작"], ["center", "가운데"], ["flex-end", "끝"], ["space-between", "양 끝 맞춤"],
  ["space-around", "고르게"]
];

/**
 * @param {object} view S, matchedRules, record, afterChange, nowLocal, flash, label, tokens()(dimension 토큰 [{name, css}])
 * @returns {{section: (target: Element, cs: CSSStyleDeclaration) => HTMLElement|null}}
 */
export function createLayoutSection(view) {
  const {S, matchedRules, record, afterChange, nowLocal, flash, label} = view;

  const matchesOnly = (selector, node) => {
    try {
      const found = node.ownerDocument.querySelectorAll(selector);
      return found.length === 1 && found[0] === node;
    } catch {
      return false;
    }
  };
  const isOwn = (rule, node) => {
    const parts = splitSelectors(rule.selector).map(matchableSelector);
    return parts.every(Boolean) && matchesOnly(parts.join(","), node);
  };
  const isStateless = rule => splitSelectors(rule.selector).every(part => part === matchableSelector(part));
  const ownSelector =
      node => [node.id && "#" + CSS.escape(node.id), [...node.classList].map(name => "." + CSS.escape(name)).join("")]
                  .find(selector => selector && matchesOnly(selector, node));

  /** 이 요소에 상태 없이 걸린 규칙(명시도·순서로 이기는 것이 먼저) */
  const activeRules = node => matchedRules(node, S.styles.map(text => parseCss(text))).filter(match => !match.state);
  const liveDecl = (rule, name) => rule.decls.findLast(d => !d.disabled && d.name.toLowerCase() === name);
  // 그 속성이나 묶음 속성(margin 등) 중 규칙에서 마지막으로 정한 것
  const settingDecl = (rule, name) => {
    const names = [name, ...shorthandsOf(name)];
    return rule.decls.findLast(d => !d.disabled && names.includes(d.name.toLowerCase()));
  };
  const usersOf = (rule, node) => {
    try {
      return node.ownerDocument.querySelectorAll(rule.selector).length;
    } catch {
      return 0;
    }
  };

  /**
   * 이 속성을 정한 규칙. 없으면 null.
   * @returns {{bi: number, rule: object, decl: object, own: boolean, count: number, shorthand: boolean}|null}
   *   shorthand: margin처럼 묶음 속성이 정했다(그 속성만 지울 수 없다)
   */
  function decide(node, name) {
    const active = activeRules(node);
    const important = active.find(({rule}) => /!important\s*$/i.test(settingDecl(rule, name)?.value ?? ""));
    const match = important ?? active.find(({rule}) => settingDecl(rule, name));
    if (!match) return null;
    const decl = settingDecl(match.rule, name);
    return {
      bi: match.bi,
      rule: match.rule,
      decl,
      shorthand: decl.name.toLowerCase() !== name,
      own: isStateless(match.rule) && isOwn(match.rule, node),
      count: usersOf(match.rule, node)
    };
  }

  /** 새 값을 적을 규칙: {selector, count}(새로 만들면 count 0), 적을 곳이 없으면 null */
  function target(node) {
    const plain = activeRules(node).filter(({rule}) => !rule.media.length && isStateless(rule));
    const own = ownSelector(node);
    const home = plain.findLast(({rule}) => isOwn(rule, node)) ?? (own ? null : plain.at(-1) ?? null);
    if (home) return {selector: home.rule.selector, count: usersOf(home.rule, node)};
    return own ? {selector: own, count: 0} : null;
  }

  /** 이 속성을 정한 선언을 지운다(물려받거나 기본값으로 돌아간다). 되돌리기 한 칸. */
  function clear(node, name, kind = "style-reset") {
    const found = decide(node, name);
    if (!found || found.shorthand) return false;
    const next = S.styles.slice();
    next[found.bi] = setDecl(next[found.bi], found.decl, "");
    record(S.styles);
    S.styles = next;
    S.log.push({at: nowLocal(), kind, label: label(node), decls: [[name, ""]]});
    afterChange();
    // 저장 상태 글자가 바뀐 뒤에 알린다(먼저 알리면 바로 덮인다)
    if (!found.own && found.count > 1) flash(`${found.rule.selector} 규칙을 쓰는 ${found.count}곳에서 지웠어요.`);
    return true;
  }

  /**
   * 선언들을 그 요소 전용 규칙에 적는다. 적을 곳이 없으면 false.
   * quiet: 되돌리기 칸을 새로 만들지 않는다(색 고르기처럼 이어지는 변경의 두 번째부터)
   */
  function write(node, decls, kind, {quiet = false} = {}) {
    const parsed = S.styles.map(text => parseCss(text));
    const active = matchedRules(node, parsed).filter(match => !match.state);
    const plain = active.filter(({rule}) => !rule.media.length && isStateless(rule));
    // 전용 규칙이 없고 전용 선택자도 못 만들면, 같은 클래스 요소가 함께 쓰는 규칙에 적는다(컴포넌트 마스터처럼)
    const own = ownSelector(node);
    const home = plain.findLast(({rule}) => isOwn(rule, node)) ?? (own ? null : plain.at(-1) ?? null);
    const edits = [], fresh = [];
    for (const [name, value] of decls) {
      // matchedRules는 이기는 규칙이 먼저다. 정한 규칙이 이 요소 전용이면(또는 전용 선택자를 못 만들면) 그 규칙을 고친다
      const deciding = active.find(({rule}) => liveDecl(rule, name));
      const writable = deciding && isStateless(deciding.rule) && !deciding.rule.media.length;
      const target = writable && (isOwn(deciding.rule, node) || !own) ? deciding : home;
      if (target)
        edits.push({block: target.bi, rule: target.rule.index, name, value});
      else
        fresh.push([name, value]);
    }
    if (fresh.length && !own) {
      flash("이 요소만 걸리는 클래스나 id가 있어야 스타일을 적을 수 있어요.");
      return false;
    }
    if (!S.styles.length) {
      flash("문서에 <style>이 없어 스타일을 적을 수 없어요.");
      return false;
    }
    // 같은 규칙 안 선언은 차례로 고쳐야 위치가 어긋나지 않는다
    let next = S.styles.slice();
    for (const edit of edits)
      next = applyEdits(next, [edit]);
    if (fresh.length) next = applyEdits(next, [{block: next.length - 1, selector: own, decls: fresh}]);
    if (next.every((text, i) => text === S.styles[i])) return false;
    const shared = edits.map(edit => active.find(match => match.bi === edit.block && match.rule.index === edit.rule))
                       .find(match => match && !isOwn(match.rule, node));
    if (!quiet) record(S.styles);
    S.styles = next;
    S.log.push({at: nowLocal(), kind, label: label(node), decls});
    afterChange();
    if (shared && !quiet)
      flash(`${shared.rule.selector} 규칙을 쓰는 ${usersOf(shared.rule, node)}곳에 함께 적용했어요.`);
    return true;
  }

  function section(target, cs) {
    if (!target || target === target.ownerDocument.body || !S.editable) return null;
    const now = layoutOf(cs);
    const set = (decls, kind = "layout") => write(target, decls, kind);
    const modes = radioChoiceGroup(
        "배치", "layout-modes",
        MODES.map(({value, label: name, glyph}) => ({value, label: name, content: [icon(glyph)]})), now.mode,
        mode => set(modeDecls(mode, Math.max(2, now.columns)), "layout-mode"));
    const rows = [modes];
    if (now.mode !== "none") {
      const gap = el("input", {
        class: "ui-input layout-gap",
        "aria-label": "간격",
        value: now.gap,
        list: "layout-gap-tokens",
        spellcheck: "false"
      });
      gap.addEventListener("change", () => {
        const value = gap.value.trim();
        if (!CSS.supports("gap", value)) {
          gap.value = now.gap;
          return flash("간격 값을 확인하세요.");
        }
        set([["gap", value]]);
      });
      const options =
          el("datalist", {id: "layout-gap-tokens"},
             ...view.tokens().map(token => el("option", {value: `var(${token.name})`, label: token.css})));
      rows.push(field("간격", el("span", {class: "layout-gap-field"}, gap, options)));
    }
    if (now.mode === "row" || now.mode === "column") {
      rows.push(
          field("정렬", selectInput(ALIGN, now.align, value => set([["align-items", value]]), {"aria-label": "정렬"})));
      rows.push(field(
          "배분",
          selectInput(JUSTIFY, now.justify, value => set([["justify-content", value]]), {"aria-label": "배분"})));
      const wrap =
          el("input", {type: "checkbox", class: "ui-checkbox", checked: now.wrap || null, "aria-label": "줄바꿈"});
      wrap.addEventListener("change", () => set([["flex-wrap", wrap.checked ? "wrap" : "nowrap"]]));
      rows.push(field("줄바꿈", wrap));
    }
    if (now.mode === "grid") {
      const columns = el("input", {
        class: "ui-input layout-columns",
        type: "number",
        min: 1,
        max: 12,
        value: now.columns || 1,
        "aria-label": "열 수"
      });
      columns.addEventListener("change", () => {
        const count = Math.min(12, Math.max(1, Math.round(columns.valueAsNumber) || 1));
        set([["grid-template-columns", `repeat(${count}, minmax(0, 1fr))`]]);
      });
      rows.push(field("열 수", columns));
    }
    return el("div", {class: "layout-section", role: "group", "aria-label": "배치"}, ...rows);
  }

  return {section, write, decide, target, clear};
}
