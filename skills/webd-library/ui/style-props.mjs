// style-props.mjs — 스타일 탭 시각 섹션의 계산(입출력 없음). 섹션마다 고칠 속성과 컨트롤 종류, 값이 토큰 하나인지 읽기,
// 값이 어디서 왔는지(출처) 정하기. 편집기 스타일 탭(style-sections.mjs)과 테스트(Node)가 함께 쓴다.

const WEIGHTS = ["100", "200", "300", "400", "500", "600", "700", "800", "900"].map(value => [value, value]);

/**
 * 섹션 목록. kind: text(글자 입력) · select(고르기) · box(간격 상자 그림).
 * 배치는 레이아웃 섹션(layout-section.mjs)이, 직접 CSS는 규칙 편집기가 그린다.
 */
export const SECTIONS = [
  {id: "layout", title: "배치", icon: "distribute-x"},
  {id: "spacing", title: "간격", icon: "spacing", props: [{kind: "box"}]}, {
    id: "size",
    title: "크기",
    icon: "stretch",
    props: [
      {name: "width", label: "너비"}, {name: "height", label: "높이"}, {name: "min-width", label: "최소 너비"},
      {name: "max-width", label: "최대 너비"}, {name: "min-height", label: "최소 높이"},
      {name: "max-height", label: "최대 높이"}, {
        name: "overflow",
        label: "넘침",
        kind: "select",
        choices: [["visible", "보이기"], ["hidden", "자르기"], ["auto", "스크롤(필요할 때)"], ["scroll", "스크롤"]]
      }
    ]
  },
  {
    id: "position",
    title: "위치",
    icon: "target-element",
    props: [
      {
        name: "position",
        label: "기준",
        kind: "select",
        choices: [
          ["static", "흐름대로"], ["relative", "제자리 기준"], ["absolute", "부모 기준"], ["fixed", "화면 기준"],
          ["sticky", "붙박이"]
        ]
      },
      {name: "top", label: "위", positioned: true}, {name: "right", label: "오른쪽", positioned: true},
      {name: "bottom", label: "아래", positioned: true}, {name: "left", label: "왼쪽", positioned: true},
      {name: "z-index", label: "쌓임 순서"}
    ]
  },
  {
    id: "type",
    title: "글자",
    icon: "text",
    props: [
      {name: "font-family", label: "글꼴"}, {name: "font-size", label: "크기"},
      {name: "font-weight", label: "굵기", kind: "select", choices: WEIGHTS}, {name: "line-height", label: "줄 높이"},
      {name: "letter-spacing", label: "자간"}, {name: "color", label: "색"}, {
        name: "text-align",
        label: "정렬",
        kind: "select",
        choices: [["start", "시작"], ["center", "가운데"], ["end", "끝"], ["justify", "양쪽"]]
      }
    ]
  },
  {
    id: "background",
    title: "배경",
    icon: "image",
    props: [{name: "background-color", label: "색"}, {name: "background-image", label: "이미지"}]
  },
  {
    id: "border",
    title: "테두리",
    icon: "bounds-box",
    props: [
      {name: "border-width", label: "두께"}, {
        name: "border-style",
        label: "모양",
        kind: "select",
        choices: [["none", "없음"], ["solid", "실선"], ["dashed", "파선"], ["dotted", "점선"], ["double", "이중선"]]
      },
      {name: "border-color", label: "색"}, {name: "border-radius", label: "모서리"}
    ]
  },
  {
    id: "effects",
    title: "효과",
    icon: "wand",
    props:
        [{name: "opacity", label: "불투명도"}, {name: "box-shadow", label: "그림자"}, {name: "cursor", label: "커서"}]
  },
  {id: "css", title: "직접 CSS", icon: "code"}
];

/** 처음 열어 둘 섹션 */
export const OPEN_BY_DEFAULT = ["layout", "spacing", "type"];

// 부모에게서 물려받는 속성(섹션에 있는 것만)
const INHERITED = new Set(
    ["font-family", "font-size", "font-weight", "line-height", "letter-spacing", "color", "text-align", "cursor"]);
export const isInherited = name => INHERITED.has(name);

/** 이 속성을 함께 정하는 묶음 속성(margin-top → margin). 묶음이 정한 값은 그 속성만 지울 수 없다. */
export function shorthandsOf(name) {
  const side = /^(margin|padding)-(top|right|bottom|left)$/.exec(name);
  if (side) return [side[1]];
  if (/^(top|right|bottom|left)$/.test(name)) return ["inset"];
  if (/^border-(width|style|color)$/.test(name)) return ["border"];
  if (/^font-(family|size|weight)$|^line-height$/.test(name)) return ["font"];
  if (/^background-(color|image)$/.test(name)) return ["background"];
  return [];
}

/** 색 값을 받는 속성 */
export const isColorProperty = name => /(^|-)color$/.test(name);

/**
 * 값 글자가 토큰 하나(var(--이름) 또는 var(--이름, 대체값))면 그 이름. 아니면 null.
 * @param {string} value
 */
export function tokenOf(value) {
  const match =
      /^\s*var\(\s*(--[\w-]+)\s*(?:,[^()]*(?:\([^()]*\)[^()]*)*)?\)\s*(?:!important)?\s*$/i.exec(String(value ?? ""));
  return match ? match[1] : null;
}

/** --color-text → color.text 처럼 토큰 경로로 읽기 좋게. 라이브러리 토큰 목록에서 경로를 찾으면 그것을 쓴다. */
export function tokenLabel(name, tokens = []) {
  return tokens.find(token => token.name === name)?.path ?? name.replace(/^--/, "");
}

/**
 * 값의 출처.
 * @param {{rule: {selector: string, media: string[]}, decl?: {name: string}, own: boolean, count: number,
 *   shorthand?: boolean}|null} decided 이 속성을 정한 규칙
 *   own: 이 요소만 걸리는 규칙, count: 그 규칙이 걸리는 요소 수, shorthand: 묶음 속성(margin 등)이 정했다
 * @param {{name: string, inheritedSame: boolean}} prop inheritedSame: 부모와 계산값이 같다
 * @returns {{kind: "own"|"shared"|"media"|"inherited"|"none", tip: string, fixed?: boolean}} fixed: 점으로 지울 수 없다
 */
export function sourceOf(decided, {name, inheritedSame}) {
  if (decided) {
    const where = decided.rule.selector;
    if (decided.rule.media.length)
      return {kind: "media", tip: `${decided.rule.media.join(" › ")} 안 ${where}에서 정했어요. 누르면 지워요.`};
    if (decided.shorthand)
      return {
        kind: decided.own ? "own" : "shared",
        tip: `${where}의 ${decided.decl.name} 묶음 값이에요. 직접 CSS에서 고쳐요.`,
        fixed: true
      };
    if (decided.own) return {kind: "own", tip: `이 요소의 ${where}에서 정했어요. 누르면 지워요.`};
    return {kind: "shared", tip: `${where} 규칙을 ${decided.count}곳이 함께 써요. 누르면 지워요.`};
  }
  if (isInherited(name) && inheritedSame) return {kind: "inherited", tip: "부모에게서 물려받은 값이에요."};
  return {kind: "none", tip: ""};
}

// 칩을 눌렀을 때 고를 속성(스타일 탭 섹션 순서)
export const APPLY_PROPERTIES = [
  "color", "background-color", "border-color", "font-size", "font-family", "font-weight", "line-height",
  "letter-spacing", "gap", "padding", "margin", "width", "max-width", "height", "border-width", "border-radius",
  "box-shadow", "opacity"
];
export const APPLY_LABELS = {
  color: "글자 색",
  "background-color": "배경 색",
  "border-color": "테두리 색",
  "font-size": "글자 크기",
  "font-family": "글꼴",
  "font-weight": "굵기",
  "line-height": "줄 높이",
  "letter-spacing": "자간",
  gap: "간격(gap)",
  padding: "안쪽 여백",
  margin: "바깥 여백",
  width: "너비",
  "max-width": "최대 너비",
  height: "높이",
  "border-width": "테두리 두께",
  "border-radius": "모서리",
  "box-shadow": "그림자",
  opacity: "불투명도"
};

/**
 * 이 토큰을 적을 수 있는 속성. 이름이 용도에 맞는 것(text → font-size 등)이 먼저.
 * @param {{type: string, name: string}} token @param {{tokenTypesFor: Function, fitsProperty: Function}} scope
 *   공용 tools/tokens/scope.mjs(브라우저와 Node가 여는 경로가 달라 넘겨받는다)
 */
export function propertiesFor(token, {tokenTypesFor, fitsProperty}) {
  const fit = APPLY_PROPERTIES.filter(name => tokenTypesFor(name).includes(token.type));
  const score = name => Number(fitsProperty(name, token.type, token.name));
  return fit.map((name, index) => ({name, index, score: score(name)}))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map(({name}) => name);
}
