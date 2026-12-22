// css-color.mjs — CSS 값 안의 색 글자를 찾고, 읽고, 같은 표기로 다시 쓴다. 스타일 탭의 색 칩(color-swatches.mjs)이 쓴다.

import {rgbToHex} from "/kit/color-picker.mjs";

// 주석·따옴표·url()은 건너뛰고, 색 함수는 괄호까지 한 덩이로 본다. 앞에 글자가 붙은 이름(--red, light-blue-ish)은 색이 아니다.
const TOKEN =
    /\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^)]*\)|#[0-9a-f]+(?![\w-])|(?<![\w-])-{0,2}[a-z_][\w-]*\(?/gi;
const COLOR_FUNCTION = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\($/i;
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
// 고를 수 있는 고정 색이 아니라 상황에 따라 정해지는 이름
const CONTEXTUAL = /^(?:currentcolor|inherit|initial|unset|revert|revert-layer)$/i;
const PROBE = "rgb(1 2 3)";

/** 여는 괄호 다음부터 짝이 맞는 닫는 괄호 뒤까지. 안 닫혔으면 -1 */
function closingAt(text, from) {
  for (let i = from, depth = 1; i < text.length; i++) {
    if (text[i] === "(")
      depth++;
    else if (text[i] === ")" && --depth === 0)
      return i + 1;
  }
  return -1;
}

/**
 * 값에 글자로 적힌 색들의 자리. var()가 든 색은 여기서 정해지지 않으므로 뺀다.
 * @param {string} name 속성 이름. red 같은 이름이 색인지 애니메이션 이름인지 가릴 때 쓴다
 * @param {string} value
 * @param {(name: string, value: string) => boolean} supports CSS.supports
 * @returns {{start: number, end: number, text: string}[]}
 */
export function findColors(name, value, supports) {
  const found = [];
  TOKEN.lastIndex = 0;
  for (let match; (match = TOKEN.exec(value));) {
    const start = match.index, word = match[0];
    let end = start + word.length;
    if (COLOR_FUNCTION.test(word)) {
      end = closingAt(value, end);
      if (end < 0) break;
      TOKEN.lastIndex = end;
      if (/\bvar\(/i.test(value.slice(start, end))) continue;
    } else if (/^var\($/i.test(word)) {
      // 대신 쓸 값(fallback)까지 건너뛴다. 보통은 쓰이지 않아 바꿔도 화면이 그대로다.
      end = closingAt(value, end);
      if (end < 0) break;
      TOKEN.lastIndex = end;
      continue;
    } else if (!HEX.test(word) && !isColorName(name, value, start, end, word, supports))
      continue;
    const text = value.slice(start, end);
    if (supports("color", text)) found.push({start, end, text});
  }
  return found;
}

function isColorName(name, value, start, end, word, supports) {
  if (!/^[a-z]+$/i.test(word) || CONTEXTUAL.test(word) || !supports("color", word)) return false;
  // 변수는 무엇이든 받으므로 값이 색 이름 하나뿐일 때만 색으로 본다.
  if (name.startsWith("--")) return value.trim() === word;
  const important = /\s*!important\s*$/i;
  return supports(name, (value.slice(0, start) + PROBE + value.slice(end)).replace(important, ""));
}

let canvas = null;
/** @param {string} text CSS 색 @returns {{rgb: number[], alpha: number}|null} 화면이 낼 수 없는 색은 가까운 값으로 자른다 */
export function readColor(text) {
  canvas ??= document.createElement("canvas").getContext("2d", {willReadFrequently: true});
  const pixel = color => {
    canvas.fillStyle = "#000";
    canvas.fillStyle = color;
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillRect(0, 0, 1, 1);
    return [...canvas.getImageData(0, 0, 1, 1).data];
  };
  // 반투명한 채로 읽으면 색이 뭉개지므로 불투명하게 바꿔 읽고 투명도는 따로 읽는다.
  if (!CSS.supports("color", `rgb(from ${text} r g b / 1)`)) return null;
  const rgb = pixel(`rgb(from ${text} r g b / 1)`).slice(0, 3);
  // 브라우저가 정리한 글자에서 읽는다. 1%보다 작은 값도 남아 색만 바꿀 때 불투명도가 변하지 않는다.
  canvas.fillStyle = text;
  const alpha = /(?:^rgba\(.*,|\/) *([\d.e-]+)\)$/.exec(canvas.fillStyle);
  return {rgb, alpha: alpha ? Number(alpha[1]) : 1};
}

/** 고른 색을 원래 글자와 같은 표기로 쓴다. rgb()는 rgb()로, 나머지는 16진으로 적는다. */
export function writeColor(original, rgb, alpha = 1) {
  if (/^rgba?\(/i.test(original))
    return alpha === 1 ? `rgb(${rgb.join(", ")})` : `rgba(${rgb.join(", ")}, ${Number(alpha.toFixed(3))})`;
  const hex = rgbToHex([...rgb, ...(alpha === 1 ? [] : [alpha * 255])]);
  return /[A-F]/.test(original) && original.startsWith("#") ? hex : hex.toLowerCase();
}
