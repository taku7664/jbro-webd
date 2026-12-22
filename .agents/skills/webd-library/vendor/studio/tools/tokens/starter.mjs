// starter.mjs — 기준 색 하나로 시작 토큰 폴더(DTCG 2025.10 파일들)를 만든다. 입출력 없는 계산만 둔다.
// 3단 구조: 기본값(primitives, color-light/dark) → 의미(semantic). 라이트·다크는 resolver의 theme modifier로 나눈다.
// theme을 맨 뒤에 읽어 모드 파일이 의미 토큰도 모드별로 덮어쓸 수 있게 한다(토큰 패널의 다크 값 고치기).
import {generatePalette, hexToOklch, toHex, toRgb} from "./palette.mjs";

export const RESOLVER_FILE = "webd.resolver.json";
const DIGITS = 4;
const round = v => Number(v.toFixed(DIGITS));

/** OKLCH 색 → DTCG color 값 */
const colorValue = color => ({colorSpace: "srgb", components: toRgb(color).map(round), hex: toHex(color)});
const hexValue = hex => colorValue(hexToOklch(hex));
const black = alpha => ({colorSpace: "srgb", components: [0, 0, 0], alpha});
const px = value => ({value, unit: "px"});
const ms = value => ({value, unit: "ms"});
const ref = path => `{${path}}`;
const steps = ramp => Object.fromEntries(ramp.map((color, i) => [String(i + 1), {$value: colorValue(color)}]));

function colorFile(scheme) {
  const functional = Object.fromEntries(Object.entries(scheme.functional).map(([name, f]) => [name, {
                                                                                solid: {$value: colorValue(f.solid)},
                                                                                text: {$value: colorValue(f.text)},
                                                                                subtle: {$value: colorValue(f.subtle)},
                                                                                on: {$value: hexValue(f.on)},
                                                                              }]));
  return {
    palette: {
      $type: "color",
      accent: steps(scheme.accent),
      neutral: steps(scheme.neutral),
      "on-accent": {$value: hexValue(scheme.onAccent)},
      ...functional,
    }
  };
}

const PRIMITIVES = {
  space: {
    $type: "dimension",
    ...Object.fromEntries([[1, 4], [2, 8], [3, 12], [4, 16], [5, 24], [6, 32], [7, 48], [8, 64]].map(
        ([step, value]) => [String(step), {$value: px(value)}])),
  },
  radius:
      {$type: "dimension", sm: {$value: px(4)}, md: {$value: px(8)}, lg: {$value: px(12)}, full: {$value: px(9999)}},
  font: {
    family: {
      $type: "fontFamily",
      sans: {$value: ["Pretendard", "system-ui", "sans-serif"]},
      mono: {$value: ["ui-monospace", "Consolas", "monospace"]},
    },
    size: {
      $type: "dimension",
      ...Object.fromEntries([
        ["xs", 12], ["sm", 14], ["md", 16], ["lg", 18], ["xl", 20], ["2xl", 24], ["3xl", 30], ["4xl", 36]
      ].map(([name, value]) => [name, {$value: px(value)}])),
    },
    weight: {$type: "fontWeight", regular: {$value: 400}, medium: {$value: 500}, bold: {$value: 700}},
    leading: {$type: "number", tight: {$value: 1.25}, normal: {$value: 1.5}},
  },
  // 반응형 프레임 폭(모바일·태블릿·데스크톱). CSS 변수는 @media에 못 쓰므로 편집기 프레임과 내보내기가 읽는다.
  breakpoint: {$type: "dimension", sm: {$value: px(375)}, md: {$value: px(768)}, lg: {$value: px(1440)}},
  duration: {$type: "duration", fast: {$value: ms(120)}, normal: {$value: ms(200)}},
  easing: {$type: "cubicBezier", standard: {$value: [0.2, 0, 0, 1]}},
  shadow: {
    $type: "shadow",
    sm: {$value: {color: black(0.08), offsetX: px(0), offsetY: px(1), blur: px(2), spread: px(0)}},
    md: {$value: {color: black(0.12), offsetX: px(0), offsetY: px(4), blur: px(12), spread: px(0)}},
  },
};

const SEMANTIC = {
  color: {
    $type: "color",
    bg: {$value: ref("palette.neutral.1")},
    surface: {$value: ref("palette.neutral.2")},
    "surface-raised": {$value: ref("palette.neutral.3")},
    border: {$value: ref("palette.neutral.6")},
    "border-strong": {$value: ref("palette.neutral.8")},
    text: {$value: ref("palette.neutral.12")},
    "text-muted": {$value: ref("palette.neutral.11")},
    action: {$value: ref("palette.accent.9")},
    "action-hover": {$value: ref("palette.accent.10")},
    "on-action": {$value: ref("palette.on-accent")},
    "accent-subtle": {$value: ref("palette.accent.3")},
    "accent-text": {$value: ref("palette.accent.11")},
    focus: {$value: ref("palette.accent.8")},
    danger: {$value: ref("palette.danger.solid")},
    "danger-text": {$value: ref("palette.danger.text")},
    success: {$value: ref("palette.success.solid")},
    warning: {$value: ref("palette.warning.solid")},
  },
  text: {
    $type: "dimension",
    body: {$value: ref("font.size.md")},
    small: {$value: ref("font.size.sm")},
    heading: {$value: ref("font.size.2xl")},
  },
  gap: {
    $type: "dimension",
    tight: {$value: ref("space.2")},
    normal: {$value: ref("space.4")},
    loose: {$value: ref("space.6")}
  },
};

/**
 * 시작 토큰 파일들. 키는 파일 이름, 값은 JSON으로 쓸 객체다.
 * @param {{seed?: string|number, chroma?: "muted"|"balanced"|"vivid"}} [options] seed 기본값은 파랑(#2f6feb)
 * @returns {Record<string, object>}
 */
export function starterTokens({seed = "#2f6feb", chroma = "balanced"} = {}) {
  const palette = generatePalette({seed, chroma});
  return {
    "primitives.tokens.json": {$description: `시작 토큰. 기준 색 ${seed}, 채도 ${chroma}`, ...PRIMITIVES},
    "color-light.tokens.json": colorFile(palette.light),
    "color-dark.tokens.json": colorFile(palette.dark),
    "semantic.tokens.json": SEMANTIC,
    [RESOLVER_FILE]: {
      version: "2025.10",
      sets: {
        primitives: {sources: [{$ref: "primitives.tokens.json"}]},
        semantic: {sources: [{$ref: "semantic.tokens.json"}]},
      },
      modifiers: {
        theme: {
          contexts: {light: [{$ref: "color-light.tokens.json"}], dark: [{$ref: "color-dark.tokens.json"}]},
          default: "light"
        },
      },
      resolutionOrder: [{$ref: "#/sets/primitives"}, {$ref: "#/sets/semantic"}, {$ref: "#/modifiers/theme"}],
    },
  };
}
