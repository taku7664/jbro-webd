// css.mjs — 해석한 DTCG 토큰을 CSS 사용자 정의 속성으로 바꾼다. 입출력 없는 계산만 둔다.

const RGB_SPACES = ["srgb-linear", "display-p3", "a98-rgb", "prophoto-rgb", "rec2020", "xyz-d65", "xyz-d50"];
const FUNCTION_SPACES = {
  hsl: "hsl",
  hwb: "hwb",
  lab: "lab",
  lch: "lch",
  oklab: "oklab",
  oklch: "oklch"
};
const DIGITS = 4;
const BYTE = 255;

const round = n => String(+n.toFixed(DIGITS));
const part = c => (c === "none" ? "none" : round(c));

/** 토큰 경로를 CSS 변수 이름으로. `color.action.bg` → `--color-action-bg` @param {string} path */
export const cssName = path => "--" + path.split(".").join("-");

/** DTCG 색 객체 → CSS 색 */
export function cssColor({colorSpace, components, alpha = 1}) {
  if (colorSpace === "srgb" && components.every(c => c !== "none")) {
    const hex = [...components, ...(alpha < 1 ? [alpha] : [])]
                    .map(c => Math.round(Math.min(1, Math.max(0, c)) * BYTE).toString(16).padStart(2, "0"))
                    .join("");
    return "#" + hex;
  }
  const tail = alpha < 1 ? ` / ${round(alpha)}` : "";
  if (colorSpace === "srgb" || RGB_SPACES.includes(colorSpace))
    return `color(${colorSpace} ${components.map(part).join(" ")}${tail})`;
  const name = FUNCTION_SPACES[colorSpace];
  if (!name) return null;
  // hsl·hwb의 채도·명도와 lab·lch의 명도는 퍼센트가 아닌 숫자로도 받으므로 그대로 적는다.
  return `${name}(${components.map(part).join(" ")}${tail})`;
}

const measure = ({value, unit}) => (value === 0 ? "0" : round(value) + unit);
const family = name => (/^[\w-]+$/.test(name) ? name : `"${name.replace(/"/g, "\\\"")}"`);

/**
 * 해석한 값을 CSS 값 글자로. 모르는 타입이면 null.
 * @param {string} type @param {any} value @returns {string|null}
 */
export function cssValue(type, value) {
  switch (type) {
    case "color":
      return cssColor(value);
    case "dimension":
    case "duration":
      return measure(value);
    case "number":
      return round(value);
    case "fontWeight":
      return String(value);
    case "fontFamily":
      return (Array.isArray(value) ? value : [value]).map(family).join(", ");
    case "cubicBezier":
      return `cubic-bezier(${value.map(round).join(", ")})`;
    case "shadow":
      return (Array.isArray(value) ? value : [value])
          .map(
              s => [s.inset ? "inset" : null,
                    ...["offsetX", "offsetY", "blur", "spread"].map(k => measure(s[k] ?? {value: 0})),
                    cssColor(s.color)]
                       .filter(Boolean)
                       .join(" "))
          .join(", ");
    default:
      return null;
  }
}

/**
 * 토큰 목록을 `이름: 값;` 줄로. 문제가 있는 토큰은 뺀다.
 * @param {Map<string, {type: string|null, value: any, problems: object[]}>} resolved
 * @returns {Map<string, string>} CSS 변수 이름 → 값
 */
export function cssDeclarations(resolved) {
  const out = new Map();
  for (const [path, token] of resolved) {
    if (token.problems.length || token.value === null) continue;
    const value = cssValue(token.type, token.value);
    if (value !== null) out.set(cssName(path), value);
  }
  return out;
}

const block = (selector, decls) =>
    decls.size ? `${selector} {\n${[...decls].map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}\n` : "";

/**
 * 모드별 선언을 하나의 스타일시트로. 첫 모드는 `:root`, 나머지 모드는 앞과 달라진 값만
 * `:root[data-theme="<모드>"]`에, `dark`는 시스템 다크 설정에도 건다.
 * @param {{name: string, decls: Map<string, string>}[]} modes 기본 모드가 맨 앞
 * @returns {string}
 */
export function buildStylesheet(modes) {
  if (!modes.length) return "";
  const [base, ...rest] = modes;
  let css = block(":root", base.decls);
  for (const mode of rest) {
    const changed = new Map([...mode.decls].filter(([k, v]) => base.decls.get(k) !== v));
    if (!changed.size) continue;
    css += block(`:root[data-theme="${mode.name}"]`, changed);
    if (mode.name === "dark")
      css += `@media (prefers-color-scheme: dark) {\n${
          block(`:root:not([data-theme="${base.name}"])`, changed).replace(/^/gm, "  ").trimEnd()}\n}\n`;
  }
  return css;
}
