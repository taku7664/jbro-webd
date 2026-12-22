// component-matrix.mjs — 컴포넌트 변형 × 상태 매트릭스 페이지. 편집기 대화상자와 CLI(components matrix)가 같은 HTML을 쓴다.
// 행은 변형 축 값의 모든 조합, 칸은 기본과 마스터 CSS에 있는 상태(호버·포커스·누름·비활성·선택). 상태는 편집기 미리보기와
// 같은 방법(states.mjs)으로 선택자를 [data-webd-<상태>]로 바꾸고 요소에 그 속성을 붙여 건다. 마우스를 올려도 바뀌지 않는다.
import {componentCss, instanceHtml} from "./components.mjs";
import {applyEdits, parseElements, startTag} from "./html-tree.mjs";
import {detachPointer, rewriteStateSelectors} from "./states.mjs";

const STATES =
    [["hover", "호버"], ["focus-visible", "포커스"], ["active", "누름"], ["checked", "선택"], ["disabled", "비활성"]];
export const MAX_COMBOS = 64;

/** 변형 축 값 조합(첫 축이 가장 바깥). 많으면 MAX_COMBOS에서 자른다. */
export function variantCombos(axes) {
  let combos = [[]];
  for (const {axis, values} of axes)
    combos = combos.flatMap(combo => values.map(value => [...combo, [axis, value]]));
  return combos.slice(0, MAX_COMBOS);
}

/** 마스터 CSS(안에 든 컴포넌트 포함)가 쓰는 상태 */
export function usedStates(css) {
  return STATES.filter(([state]) => new RegExp(`(?<!:):${state}(?![\\w-])`).test(css));
}

const escapeText = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** 인스턴스 여는 태그에 속성을 더한다 */
function withAttrs(html, attrs) {
  const node = parseElements(html).children[0];
  return applyEdits(
      html, [{start: node.start, end: node.openEnd, text: startTag(node.tag, [...node.attrs, ...attrs])}]);
}

/**
 * @param {object} master 마스터(name·root·css·variants·uses) @param {Map<string, object>} masters 이름 → 마스터
 * @param {{tokens?: string}} [options] tokens는 토큰 블록 안쪽 글(@layer webd-tokens …)
 * @returns {{html: string, combos: number, states: string[], cut: boolean}}
 */
export function matrixHtml(master, masters, {tokens = ""} = {}) {
  const combos = variantCombos(master.variants);
  const total = master.variants.reduce((n, {values}) => n * values.length, 1);
  const sample = instanceHtml(master);
  const css = componentCss(`<body>${sample}</body>`, masters) || "";
  const states = usedStates(css);
  const head = ["기본", ...states.map(([, label]) => label)];
  const cell = (combo, state) => {
    const attrs = combo.map(([axis, value]) => ({name: `data-${axis}`, value}));
    let html = instanceHtml(master, {attrs});
    if (state === "disabled")
      html = withAttrs(html, [
        {name: "data-webd-disabled", value: null}, {name: "disabled", value: null},
        {name: "aria-disabled", value: "true"}
      ]);
    else if (state)
      html = withAttrs(html, [{name: `data-webd-${state}`, value: null}]);
    return `<td>${html}</td>`;
  };
  const rows = combos.map(
      combo => `<tr><th scope="row">${
          escapeText(combo.map(([axis, value]) => `${axis}=${value}`).join(" · ") || "기본")}</th>${
              [null, ...states.map(([state]) => state)].map(state => cell(combo, state)).join("")}</tr>`);
  const page = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>${escapeText(master.name)} 매트릭스</title>
<style>${tokens}</style>
<style>${detachPointer(rewriteStateSelectors(css))}</style>
<style>
body { margin: 0; padding: 16px; background: #fff; color: #222; font: 12px/1.4 system-ui, sans-serif; }
table { border-collapse: collapse; }
th { padding: 8px 12px; color: #666; font-weight: 500; text-align: start; white-space: nowrap; }
td { padding: 12px; border: 1px dashed #ccc; vertical-align: middle; }
</style>
</head>
<body>
<table data-webd-matrix="${escapeText(master.name)}">
<thead><tr><th></th>${head.map(label => `<th scope="col">${label}</th>`).join("")}</tr></thead>
<tbody>
${rows.join("\n")}
</tbody>
</table>
</body>
</html>
`;
  return {
    html: page,
    combos: combos.length,
    states: ["default", ...states.map(([state]) => state)],
    cut: total > combos.length
  };
}
