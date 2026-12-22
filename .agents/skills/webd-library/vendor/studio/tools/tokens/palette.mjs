// palette.mjs — 기준 색 하나로 라이트·다크 12단계 색과 기능 색을 만든다(OKLCH). 입출력 없는 계산만 둔다.
// jbro-webd `skills/webd/scripts/palette.mjs`(같은 저자, MIT)의 변환식과 단계 설계를 옮겼다.
// 단계 역할: 1–2 바탕, 3–5 컴포넌트 면, 6–8 경계, 9 진한 면(버튼), 10 hover, 11 보조 글자, 12 본문 글자.
// 대비는 계산해서 맞춘다: 11단계 ≥ 4.5, 12단계 ≥ 7(2단계 바탕 기준), 9단계 위 글자 ≥ 4.5.

const toLinear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055);
const BYTE = 255;

// clang-format off
/** OKLCH → sRGB(0–1, 범위 밖일 수 있음). Björn Ottosson의 공개 공식 */
export function oklchToRgb(L, C, H) {
  const h = (H * Math.PI) / 180, a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toGamma);
}

/** sRGB(0–1) → OKLCH */
export function rgbToOklch(r, g, b) {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return {L, C: Math.hypot(A, B), H};
}
// clang-format on

const GAMUT_SLACK = 0.0005;
const GAMUT_STEPS = 24;
const inGamut = rgb => rgb.every(v => v >= -GAMUT_SLACK && v <= 1 + GAMUT_SLACK);

/** 색상·밝기를 두고 채도만 줄여 sRGB 안으로 넣는다. */
export function fitGamut(L, C, H) {
  if (inGamut(oklchToRgb(L, C, H))) return {L, C, H};
  let lo = 0, hi = C;
  for (let i = 0; i < GAMUT_STEPS; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToRgb(L, mid, H)))
      lo = mid;
    else
      hi = mid;
  }
  return {L, C: lo, H};
}

/** OKLCH → sRGB 0–1 세 값(범위 안으로 자름) */
export const toRgb = ({L, C, H}) => oklchToRgb(L, C, H).map(v => Math.min(1, Math.max(0, v)));
export const toHex = color => "#" + toRgb(color).map(v => Math.round(v * BYTE).toString(16).padStart(2, "0")).join("");

/** #rgb·#rrggbb → OKLCH. 형식이 아니면 던진다. */
export function hexToOklch(hex) {
  const h = String(hex).replace("#", "");
  const full = h.length === 3 ? [...h].map(c => c + c).join("") : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) throw Object.assign(new Error(`#hex 색이 아닙니다: ${hex}`), {code: 1});
  return rgbToOklch(...[0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / BYTE));
}

/** 두 #hex 색의 WCAG 대비 */
export function contrast(hexA, hexB) {
  const lum = hex => {
    const [r, g, b] = [1, 3, 5].map(i => toLinear(parseInt(hex.slice(i, i + 2), 16) / BYTE));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [x, y] = [lum(hexA), lum(hexB)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// clang-format off
const PEAK = {muted: 0.07, balanced: 0.12, vivid: 0.17};
const LIGHT_L = [0.99, 0.975, 0.945, 0.915, 0.88, 0.84, 0.785, 0.71, 0.56, 0.51, 0.47, 0.27];
const DARK_L = [0.16, 0.19, 0.235, 0.27, 0.305, 0.345, 0.405, 0.49, 0.64, 0.69, 0.82, 0.95];
// 단계별 채도 비율: 바탕은 거의 무채, 9단계에서 최대
const CHROMA_SHAPE = [0.06, 0.1, 0.22, 0.32, 0.44, 0.55, 0.66, 0.8, 1, 0.97, 0.8, 0.45];
// clang-format on
// 다크: 같은 채도가 어두운 바탕에서 튀므로 전체를 낮춘다.
const DARK_CHROMA = 0.82;
const NEUTRAL_PEAK = 0.1, NEUTRAL_SHARE = 0.12;
const TEXT_TARGETS = [[10, 4.5], [11, 7]];
const SOLID = 8, SOLID_HOVER = 9, SOLID_HOVER_GAP = 0.04, MIN_TEXT = 4.5;
const NUDGE = 0.01, NUDGE_LIMIT = 60, L_MIN = 0.05, L_MAX = 0.99;
const FUNCTIONAL = {
  success: 150,
  warning: 75,
  danger: 27,
  info: 245
};

const rampOf = (hue, peak, dark) =>
    (dark ? DARK_L : LIGHT_L).map((L, i) => fitGamut(L, peak * CHROMA_SHAPE[i] * (dark ? DARK_CHROMA : 1), hue));

/** 11·12단계 글자가 2단계 바탕 위에서 기준을 넘을 때까지 밝기를 민다. */
function solveText(ramp, dark) {
  const bg = toHex(ramp[1]);
  for (const [i, need] of TEXT_TARGETS) {
    let c = ramp[i];
    for (let k = 0; k < NUDGE_LIMIT && contrast(toHex(c), bg) < need; k++)
      c = fitGamut(Math.min(L_MAX, Math.max(L_MIN, c.L + (dark ? NUDGE : -NUDGE))), c.C, c.H);
    ramp[i] = c;
  }
  return ramp;
}

/** 9단계(진한 면) 위 글자색: 흰색과 가장 어두운 단계 중 대비가 높은 쪽. 둘 다 4.5 미만이면 9단계 밝기를 고친다. */
function solveSolid(ramp, dark) {
  const white = "#ffffff";
  for (let k = 0; k < NUDGE_LIMIT; k++) {
    const solid = toHex(ramp[SOLID]);
    const deep = toHex(dark ? ramp[0] : ramp[11]);
    const onWhite = contrast(white, solid), onDeep = contrast(deep, solid);
    if (Math.max(onWhite, onDeep) >= MIN_TEXT) return onWhite >= onDeep ? white : deep;
    const darker = onWhite >= onDeep;
    const c = ramp[SOLID];
    ramp[SOLID] = fitGamut(c.L + (darker ? -NUDGE : NUDGE), c.C, c.H);
    ramp[SOLID_HOVER] = fitGamut(
        ramp[SOLID].L + (darker ? -SOLID_HOVER_GAP : SOLID_HOVER_GAP), ramp[SOLID_HOVER].C, ramp[SOLID_HOVER].H);
  }
  return white;
}

function scheme(hue, peak, dark) {
  const accent = solveText(rampOf(hue, peak, dark), dark);
  const onAccent = solveSolid(accent, dark);
  const neutral = solveText(rampOf(hue, Math.min(peak, NEUTRAL_PEAK) * NEUTRAL_SHARE, dark), dark);
  const functional = Object.fromEntries(Object.entries(FUNCTIONAL).map(([name, h]) => {
    const ramp = solveText(rampOf(h, Math.max(peak, PEAK.balanced), dark), dark);
    const on = solveSolid(ramp, dark);
    return [name, {solid: ramp[SOLID], text: ramp[10], subtle: ramp[2], on}];
  }));
  return {accent, neutral, onAccent, functional};
}

/**
 * 기준 색으로 라이트·다크 단계를 만든다.
 * @param {{seed: string|number, chroma?: "muted"|"balanced"|"vivid"}} options seed는 #hex 또는 색상각(0–360)
 * @returns {{hue: number, light: ReturnType<typeof scheme>, dark: ReturnType<typeof scheme>}}
 */
export function generatePalette({seed, chroma = "balanced"}) {
  const hue = typeof seed === "string" && seed.startsWith("#") ? hexToOklch(seed).H : Number(seed);
  if (!Number.isFinite(hue)) throw Object.assign(new Error("기준 색은 #hex나 0–360 숫자여야 합니다."), {code: 1});
  if (!PEAK[chroma]) throw Object.assign(new Error("채도는 muted, balanced, vivid 중 하나입니다."), {code: 1});
  const h = ((hue % 360) + 360) % 360;
  return {hue: h, light: scheme(h, PEAK[chroma], false), dark: scheme(h, PEAK[chroma], true)};
}
