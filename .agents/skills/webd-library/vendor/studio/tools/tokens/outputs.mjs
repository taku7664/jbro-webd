// outputs.mjs — 해석한 토큰을 다른 형식으로 낸다: Tailwind v4 `@theme`, 한 파일로 묶은 DTCG JSON. 입출력 없음.
// CSS 변수 스타일시트는 folder.mjs가 만든 css를 그대로 쓴다.
import {cssName, cssValue} from "./css.mjs";

// Tailwind v4 테마 이름공간. 경로 앞부분이 맞으면 그 이름공간 변수로, 아니면 토큰 CSS 이름 그대로 둔다(유틸리티 없음).
const NAMESPACES = [
  ["color", "color", "--color-"], ["dimension", "space.", "--spacing-"], ["dimension", "gap.", "--spacing-gap-"],
  ["dimension", "radius.", "--radius-"], ["dimension", "font.size.", "--text-"], ["dimension", "text.", "--text-"],
  ["dimension", "breakpoint.", "--breakpoint-"], ["fontFamily", "font.family.", "--font-"],
  ["fontFamily", "font.", "--font-"], ["fontWeight", "font.weight.", "--font-weight-"],
  ["shadow", "shadow.", "--shadow-"], ["cubicBezier", "ease.", "--ease-"], ["cubicBezier", "easing.", "--ease-"],
  ["cubicBezier", "motion.", "--ease-"], ["number", "font.leading.", "--leading-"], ["number", "leading.", "--leading-"]
];

/** 토큰 경로 → Tailwind 테마 변수 이름 */
export function tailwindName(type, path) {
  if (type === "color") return "--color-" + path.replace(/^color\./, "").split(".").join("-");
  for (const [kind, prefix, name] of NAMESPACES)
    if (kind === type && path.startsWith(prefix)) return name + path.slice(prefix.length).split(".").join("-");
  return cssName(path);
}

/**
 * Tailwind v4 `@theme` 블록. 값은 기본 모드 값이다. 색 변수는 토큰 CSS 이름과 같아서(`--color-bg`) tokens.css를
 * 뒤에 불러오면 다크 모드 값이 유틸리티에도 적용된다. 서로 다른 토큰이 같은 이름이 되면(`font.size.sm`과 `text.sm`
 * → `--text-sm`) 앞의 토큰만 넣고 collisions로 알린다.
 * @param {Map<string, {type: string, value: any, problems: object[]}>} tokens 기본 모드 토큰
 * @returns {{css: string, collisions: {name: string, paths: string[]}[]}} paths 맨 앞이 넣은 토큰
 */
export function tailwindTheme(tokens) {
  const lines = [], owners = new Map();
  for (const [path, token] of tokens) {
    if (token.problems.length || token.value === null) continue;
    const value = cssValue(token.type, token.value);
    if (value === null) continue;
    const name = tailwindName(token.type, path);
    if (owners.has(name)) {
      owners.get(name).push(path);
      continue;
    }
    owners.set(name, [path]);
    lines.push(`  ${name}: ${value};`);
  }
  const collisions = [...owners].filter(([, paths]) => paths.length > 1).map(([name, paths]) => ({name, paths}));
  return {css: `@theme {\n${lines.join("\n")}\n}\n`, collisions};
}

/**
 * 모드를 한 파일로 묶은 DTCG JSON. 기본 모드 원문 값(별칭 유지)을 `$value`에, 다른 모드에서 달라진 값은
 * `$extensions["com.jbro.webd"].modes`에 둔다. 문제가 있는 토큰은 뺀다.
 * @param {{name: string, tokens: Map<string, object>}[]} modes 기본 모드가 맨 앞 @returns {object}
 */
export function dtcgBundle(modes) {
  const [base, ...rest] = modes;
  const root = {};
  if (!base) return root;
  for (const [path, token] of base.tokens) {
    if (token.problems.length) continue;
    const parts = path.split(".");
    let node = root;
    for (const part of parts.slice(0, -1))
      node = node[part] ??= {};
    const entry = {$type: token.type, $value: token.raw};
    if (token.description) entry.$description = token.description;
    const others = {};
    for (const mode of rest) {
      const other = mode.tokens.get(path);
      if (other && !other.problems.length && JSON.stringify(other.raw) !== JSON.stringify(token.raw))
        others[mode.name] = other.raw;
    }
    if (Object.keys(others).length) entry.$extensions = {"com.jbro.webd": {modes: others}};
    node[parts.at(-1)] = entry;
  }
  return root;
}
