// lint.mjs — CSS 값에서 토큰 밖 값(하드코딩)을 찾고 같은 값·가까운 값 토큰을 붙인다. 입출력 없는 계산만 둔다.
// 편집기(브라우저 /tools/tokens/lint.mjs)와 CLI(Node)가 같은 계산을 쓴다. 같은 폴더 모듈만 import한다.
// 규칙: 속성에 맞는 타입(scope.mjs)의 값 조각만 본다. var()·calc() 같은 함수 안, 허용 값, 키워드, 상대 단위(em·%·vw 등)는
// 보지 않는다. 정확: 색은 sRGB 8비트와 알파가 같을 때, 길이는 px 환산(1rem = 16px)이 같을 때. 가까움: 색 ΔE2000 ≤ 2(알파
// 같음), 길이 ±1px 또는 ±4%, 숫자·시간 ±4%. 가까운 값은 자동으로 바꾸지 않는다.
import {oklchToRgb} from "./palette.mjs";
import {fitsProperty, tokenTypesFor, valueSegments} from "./scope.mjs";

export const ALLOWED = [
  "transparent", "currentcolor", "inherit", "initial", "unset", "revert", "revert-layer", "none", "auto", "0", "100%"
];
const SKIP_FUNCTION =
    /^(var|calc|min|max|clamp|env|attr|url|image-set|linear-gradient|radial-gradient|conic-gradient|repeating-[a-z-]+)\(/i;
const DEFAULT_ALLOWED = new Set(ALLOWED);
const WHOLE = ["fontFamily", "shadow"];
const REM = 16;
const NEAR_COLOR = 2;
const NEAR_PX = 1;
const NEAR_RATIO = 0.04;
const BYTE = 255;
const NAMED = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  maroon: "#800000",
  purple: "#800080",
  fuchsia: "#ff00ff",
  lime: "#00ff00",
  olive: "#808000",
  yellow: "#ffff00",
  navy: "#000080",
  teal: "#008080",
  aqua: "#00ffff",
  orange: "#ffa500",
};
const WEIGHTS = {
  normal: 400,
  bold: 700
};

const num = text => Number.parseFloat(text);
const pct = (text, scale) => (text.endsWith("%") ? num(text) / 100 * scale : num(text));

/** 색 글자 → [r, g, b](0–255) + a(0–1). 읽지 못하면 null */
export function parseColor(text) {
  let t = text.trim().toLowerCase();
  if (NAMED[t]) t = NAMED[t];
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(t);
  if (m) {
    let hex = m[1];
    if (hex.length <= 4) hex = [...hex].map(c => c + c).join("");
    const bytes = hex.match(/../g).map(h => parseInt(h, 16));
    return {rgb: bytes.slice(0, 3), alpha: bytes.length === 4 ? bytes[3] / BYTE : 1};
  }
  m = /^(rgba?|hsla?|oklch)\(([^)]*)\)$/.exec(t);
  if (!m) return null;
  const parts = m[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const alpha = parts[3] === undefined ? 1 : pct(parts[3], 1);
  let rgb;
  if (m[1].startsWith("rgb"))
    rgb = parts.slice(0, 3).map(p => pct(p, BYTE));
  else if (m[1].startsWith("hsl")) {
    // hsl의 채도·명도는 %든 숫자든 0–100
    const [h, sat, light] = [num(parts[0]), num(parts[1]) / 100, num(parts[2]) / 100];
    const k = n => (n + h / 30) % 12;
    const a = sat * Math.min(light, 1 - light);
    rgb = [0, 8, 4].map(n => (light - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * BYTE);
  } else {
    const L = pct(parts[0], 1), C = parts[1].endsWith("%") ? num(parts[1]) / 100 * 0.4 : num(parts[1]);
    rgb = oklchToRgb(L, C, num(parts[2])).map(v => Math.min(1, Math.max(0, v)) * BYTE);
  }
  if (rgb.some(Number.isNaN) || Number.isNaN(alpha)) return null;
  return {rgb: rgb.map(v => Math.round(Math.min(BYTE, Math.max(0, v)))), alpha: Math.min(1, Math.max(0, alpha))};
}

/** sRGB(0–255) → CIE Lab(D65) */
function lab([r, g, b]) {
  const lin = c => {
    const v = c / BYTE;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [R, G, B] = [r, g, b].map(lin);
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** 두 sRGB 색의 CIEDE2000 차이 */
export function deltaE2000(a, b) {
  const [L1, a1, b1] = lab(a), [L2, a2, b2] = lab(b);
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const p1 = (1 + G) * a1, p2 = (1 + G) * a2;
  const Cp1 = Math.hypot(p1, b1), Cp2 = Math.hypot(p2, b2);
  const hue = (bb, aa) => (bb === 0 && aa === 0 ? 0 : (Math.atan2(bb, aa) / rad + 360) % 360);
  const h1 = hue(b1, p1), h2 = hue(b2, p2);
  const dL = L2 - L1, dC = Cp2 - Cp1;
  let dh = 0;
  if (Cp1 * Cp2 !== 0) dh = Math.abs(h2 - h1) <= 180 ? h2 - h1 : h2 - h1 > 180 ? h2 - h1 - 360 : h2 - h1 + 360;
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin(dh * rad / 2);
  const Lm = (L1 + L2) / 2, Cpm = (Cp1 + Cp2) / 2;
  let hm = h1 + h2;
  if (Cp1 * Cp2 !== 0)
    hm = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) -
      0.2 * Math.cos((4 * hm - 63) * rad);
  const SL = 1 + 0.015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2);
  const SC = 1 + 0.045 * Cpm, SH = 1 + 0.015 * Cpm * T;
  const RT = -2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

const squash = text => text.trim().toLowerCase().replace(/["']/g, "").replace(/\s*,\s*/g, ",").replace(/\s+/g, " ");

/**
 * 값 조각 하나를 타입과 비교용 값으로. 보지 않을 조각이면 null.
 * @param {string} text @param {string[]} types 속성이 받는 타입 @param {Set<string>} allowed 소문자 허용 값
 * @returns {{type: string, color?: object, amount?: number, text?: string}|null}
 */
export function classify(text, types, allowed = DEFAULT_ALLOWED) {
  const t = text.trim();
  const lower = t.toLowerCase();
  if (!t || allowed.has(lower) || SKIP_FUNCTION.test(t)) return null;
  if (types.includes("color")) {
    const looksColor = /^#|^(rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(/i.test(t) || NAMED[lower];
    if (looksColor) return {type: "color", color: parseColor(t), text: squash(t)};
  }
  let m = /^(-?\d*\.?\d+)(px|rem)$/i.exec(t);
  if (m && types.includes("dimension"))
    return {type: "dimension", amount: num(m[1]) * (m[2].toLowerCase() === "rem" ? REM : 1)};
  m = /^(-?\d*\.?\d+)(ms|s)$/i.exec(t);
  if (m && types.includes("duration"))
    return {type: "duration", amount: num(m[1]) * (m[2].toLowerCase() === "s" ? 1000 : 1)};
  if (types.includes("fontWeight") && (WEIGHTS[lower] || /^\d+$/.test(t)))
    return {type: "fontWeight", amount: WEIGHTS[lower] ?? num(t)};
  if (/^-?\d*\.?\d+$/.test(t) && types.includes("number")) return {type: "number", amount: num(t)};
  if (/^cubic-bezier\(/i.test(t) && types.includes("cubicBezier")) return {type: "cubicBezier", text: squash(t)};
  return null;
}

/** 토큰 하나와 값 조각의 거리. 같으면 0, 가까우면 양수, 멀면 null */
function distance(piece, token) {
  if (token.type !== piece.type) return null;
  const other = token.type === "fontFamily" || token.type === "shadow" ? {text: squash(token.css)} :
                                                                         classify(token.css, [token.type]);
  if (!other) return null;
  if (piece.type === "color") {
    if (!piece.color || !other.color) return piece.text === other.text ? 0 : null;
    if (Math.abs(piece.color.alpha - other.color.alpha) > 0.5 / BYTE) return null;
    if (piece.color.rgb.every((c, i) => c === other.color.rgb[i])) return 0;
    const d = deltaE2000(piece.color.rgb, other.color.rgb);
    return d <= NEAR_COLOR ? Math.max(d, 1e-6) : null;
  }
  if (piece.amount !== undefined && other.amount !== undefined) {
    const d = Math.abs(piece.amount - other.amount);
    if (d < 1e-6) return 0;
    const limit = Math.max(piece.type === "dimension" ? NEAR_PX : 0, Math.abs(other.amount) * NEAR_RATIO);
    return d <= limit ? d : null;
  }
  return piece.text === other.text ? 0 : null;
}

/**
 * 선언 값 하나의 토큰 밖 값들. 후보는 속성 용도에 맞는 토큰(fitsProperty)을 우선한다.
 * 모드마다 값이 다른 토큰(varies)은 값이 같아도 "near"(승인 필요)로 둔다.
 * @param {string} property @param {string} value
 * @param {{name: string, type: string|null, css: string|null, problem?: string|null, varies?: boolean}[]} tokens
 *   의미 토큰이 앞
 * @returns {{start: number, end: number, text: string, type: string, match: "exact"|"near"|"none",
 *            candidates: {name: string, css: string, distance: number, varies: boolean}[]}[]}
 * @param {{allow?: string[]}} [options] 프로젝트 허용 값(webd.lint.json의 allow)
 */
export function lintValue(property, value, tokens, {allow = []} = {}) {
  const types = tokenTypesFor(property);
  if (!types.length || /^\s*$/.test(value)) return [];
  // 프로젝트 허용 값: "320px"는 모든 속성, "width: 320px"는 그 속성에서만
  const prop = property.trim().toLowerCase();
  const allowed = new Set(ALLOWED);
  for (const entry of allow) {
    const [head, ...rest] = String(entry).toLowerCase().split(":");
    if (!rest.length)
      allowed.add(head.trim());
    else if (head.trim() === prop)
      allowed.add(rest.join(":").trim());
  }
  const whole = types.find(type => WHOLE.includes(type));
  let pieces;
  if (whole) {
    const t = value.trim();
    if (allowed.has(t.toLowerCase()) || /\bvar\(/i.test(t)) return [];
    const start = value.indexOf(t);
    pieces = [{start, end: start + t.length, text: t, info: {type: whole, text: squash(t)}}];
  } else
    pieces = valueSegments(value).map(s => ({...s, info: classify(s.text, types, allowed)}));
  const usable = tokens.filter(token => !token.problem && token.css);
  const out = [];
  for (const {start, end, text, info} of pieces) {
    if (!info) continue;
    // 그 용도(간격·반경·배경색 등)의 토큰이 프로젝트에 있으면 그 안에서만 고른다. 값이 같아도 글자 크기 토큰으로
    // 여백을 바꾸지 않게. 용도에 맞는 이름이 하나도 없으면(이름 규칙이 다른 프로젝트) 타입이 맞는 전부.
    const sameType = usable.filter(token => token.type === info.type);
    const fitting = sameType.filter(token => fitsProperty(property, info.type, token.name));
    const scored = [];
    for (const token of fitting.length ? fitting : sameType) {
      const d = distance(info, token);
      if (d !== null) scored.push({name: token.name, css: token.css, distance: d, varies: Boolean(token.varies)});
    }
    // 모드마다 값이 다른 토큰(varies)은 기본 모드에서 같아도 다른 모드 화면이 바뀌므로 같은 값으로 치지 않는다.
    const exact = scored.filter(s => s.distance === 0 && !s.varies);
    const near = scored.filter(s => s.distance > 0 || s.varies)
                     .sort((a, b) => a.distance - b.distance || Number(a.varies) - Number(b.varies))
                     .slice(0, 3);
    const match = exact.length ? "exact" : near.length ? "near" : "none";
    out.push({start, end, text, type: info.type, match, candidates: exact.length ? exact : near});
  }
  return out;
}

const byte = n => Math.round(n).toString(16).padStart(2, "0");

/**
 * 문서 :root 사용자 정의 속성 값을 토큰으로 옮길 때의 타입과 입력 글(edit.mjs parseInput이 읽는 형식).
 * 색은 #hex(알파가 있으면 8자리), 길이·시간·숫자는 그대로. 다른 값(var()·calc()·키워드 등)은 null.
 * @param {string} value @returns {{type: string, text: string}|null}
 */
export function inferToken(value) {
  const t = String(value).trim();
  const color = /^#|^(rgba?|hsla?|oklch)\(/i.test(t) || NAMED[t.toLowerCase()] ? parseColor(t) : null;
  if (color)
    return {
      type: "color",
      text: "#" + [...color.rgb, ...(color.alpha < 1 ? [color.alpha * BYTE] : [])].map(byte).join("")
    };
  if (/^-?\d*\.?\d+(px|rem)$/i.test(t)) return {type: "dimension", text: t.toLowerCase()};
  if (/^\d*\.?\d+(ms|s)$/i.test(t)) return {type: "duration", text: t.toLowerCase()};
  if (/^-?\d*\.?\d+$/.test(t)) return {type: "number", text: t};
  return null;
}

/** CSS 값 a가 타입 type의 토큰 CSS 값 b와 같은 값인지(색 8비트·알파, 길이 px 환산) */
export function sameValue(type, a, b) {
  if (WHOLE.includes(type)) return squash(a) === squash(b);
  const piece = classify(a, [type], new Set());
  const d = piece ? distance(piece, {type, css: b}) : null;
  return d === null ? squash(a) === squash(b) : d === 0;
}
