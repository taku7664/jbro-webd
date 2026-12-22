// scope.mjs — CSS 속성에 맞는 토큰 타입. 편집기 토큰 선택기(브라우저)와 하드코딩 검사(Node)가 함께 쓴다. import 없음.
// 줄임 속성(border·outline·transition·animation)은 여러 타입을 받는다.

const COLOR = [
  "color", "background", "background-color", "border-color", "border-top-color", "border-right-color",
  "border-bottom-color", "border-left-color", "border-block-color", "border-inline-color", "outline-color", "fill",
  "stroke", "text-decoration-color", "caret-color", "accent-color", "column-rule-color"
];
const DIMENSION = [
  "gap",
  "row-gap",
  "column-gap",
  "top",
  "right",
  "bottom",
  "left",
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "block-size",
  "inline-size",
  "min-block-size",
  "max-block-size",
  "min-inline-size",
  "max-inline-size",
  "flex-basis",
  "font-size",
  "letter-spacing",
  "word-spacing",
  "text-indent",
  "outline-width",
  "outline-offset",
  "border-width",
  "border-radius"
];
const DIMENSION_PREFIX = [
  "padding", "margin", "inset", "border-top-", "border-right-", "border-bottom-", "border-left-", "border-start-",
  "border-end-", "border-block-", "border-inline-"
];
const SINGLE = {
  "font-family": ["fontFamily"],
  "font-weight": ["fontWeight"],
  "line-height": ["number"],
  opacity: ["number"],
  "z-index": ["number"],
  "box-shadow": ["shadow"],
  "transition-duration": ["duration"],
  "animation-duration": ["duration"],
  "transition-delay": ["duration"],
  "animation-delay": ["duration"],
  "transition-timing-function": ["cubicBezier"],
  "animation-timing-function": ["cubicBezier"],
  border: ["dimension", "color"],
  outline: ["dimension", "color"],
  transition: ["duration", "cubicBezier"],
  animation: ["duration", "cubicBezier"],
};

/**
 * CSS 속성에 쓸 수 있는 토큰 타입. 사용자 정의 속성(--x)과 모르는 속성은 빈 목록.
 * @param {string} property @returns {string[]}
 */
export function tokenTypesFor(property) {
  const name = String(property ?? "").trim().toLowerCase();
  if (!name || name.startsWith("--")) return [];
  if (SINGLE[name]) return SINGLE[name];
  if (COLOR.includes(name)) return ["color"];
  if (DIMENSION.includes(name)) return ["dimension"];
  if (DIMENSION_PREFIX.some(prefix => name.startsWith(prefix))) {
    if (/-color$/.test(name)) return ["color"];
    if (/-style$/.test(name)) return [];
    return ["dimension"];
  }
  return [];
}

/**
 * 값 글을 괄호 밖의 공백·쉼표·슬래시로 나눈 조각들(괄호 안은 한 조각).
 * @param {string} value @returns {{start: number, end: number, text: string}[]}
 */
export function valueSegments(value) {
  const parts = [];
  let depth = 0, start = -1;
  for (let i = 0; i <= value.length; i++) {
    const c = value[i];
    const gap = c === undefined || (depth === 0 && /[\s,/]/.test(c));
    if (c === "(") depth++;
    if (c === ")") depth = Math.max(0, depth - 1);
    if (gap) {
      if (start >= 0) parts.push({start, end: i, text: value.slice(start, i)});
      start = -1;
    } else if (start < 0)
      start = i;
  }
  return parts;
}

/**
 * 값 글에서 pos가 든 값 하나의 범위. 괄호 밖의 공백·쉼표·슬래시로 나눈다. 빈 칸이면 끝 자리.
 * @param {string} value @param {number} pos @returns {{start: number, end: number}}
 */
export function segmentAt(value, pos) {
  const parts = valueSegments(value);
  if (!parts.length) return {start: value.length, end: value.length};
  return parts.find(p => pos >= p.start && pos <= p.end) ?? parts.at(-1);
}

const SPACING = /^(margin|padding|gap|row-gap|column-gap|inset|top|right|bottom|left|text-indent)\b/;
const SIZE = /^(width|height|min-|max-|block-size|inline-size|flex-basis)/;

/** 속성·타입에 맞는 토큰 이름 조각(용도). 모르면 빈 목록. */
function hints(property, type) {
  const p = String(property ?? "").trim().toLowerCase();
  switch (type) {
    case "color":
      if (p.startsWith("background")) return ["bg", "surface", "background"];
      if (/^(border|outline|column-rule)/.test(p)) return ["border", "outline", "line", "focus"];
      if (p === "fill" || p === "stroke") return ["fill", "stroke", "icon"];
      if (p === "accent-color") return ["accent", "action"];
      return ["text", "fg", "on", "ink", "foreground"];
    case "dimension":
      if (p.includes("radius")) return ["radius", "rounded"];
      if (/^(border|outline)/.test(p)) return ["border", "stroke", "line", "outline"];
      if (p === "font-size") return ["font-size", "text"];
      if (p === "letter-spacing" || p === "word-spacing") return ["tracking", "letter-spacing"];
      if (SPACING.test(p)) return ["space", "spacing", "gap", "inset"];
      if (SIZE.test(p)) return ["size", "width", "height", "container", "space"];
      return [];
    case "number":
      if (p === "line-height") return ["leading", "line-height"];
      if (p === "opacity") return ["opacity"];
      if (p === "z-index") return ["z", "layer", "z-index"];
      return [];
    case "fontWeight":
      return ["weight"];
    case "fontFamily":
      return ["font-family", "family"];
    case "shadow":
      return ["shadow", "elevation"];
    case "duration":
      return ["duration", "motion"];
    case "cubicBezier":
      return ["easing", "ease"];
    default:
      return [];
  }
}

/**
 * 토큰 이름이 그 속성의 용도에 맞는지(간격 속성 → space·gap, 배경색 → bg·surface 등). 이름 조각 단위로 본다.
 * @param {string} property @param {string} type @param {string} name `--space-4` 같은 CSS 변수 이름
 */
export function fitsProperty(property, type, name) {
  const bare = String(name).replace(/^--/, "").toLowerCase();
  const parts = bare.split("-");
  return hints(property, type).some(hint => (hint.includes("-") ? bare.includes(hint) : parts.includes(hint)));
}
