// extract.mjs — 기존 CSS 값과 이미지 색에서 토큰 후보를 뽑는다. 입출력 없는 계산만 둔다(브라우저·Node 공용).
// 값 조각은 lint.mjs와 같은 규칙으로 읽는다(속성에 맞는 타입, var()·calc() 안·허용 값·상대 단위는 보지 않음).
// 용도(role)를 속성으로 나눈다: 색은 글자·배경·테두리·강조, 길이는 간격·글자 크기·반경. 너비·높이 같은 배치 크기는
// 시스템 토큰이 아니라서 뽑지 않는다. 비슷한 값은 많이 쓴 값을 대표로 묶는다(색 ΔE2000 ≤ 3·알파 같음,
// 길이 ±1px 또는 ±5%). 프로젝트에 같은 값 토큰이 이미 있으면 후보에서 빼고 covered로 센다(tokens fix가 맡는다).
import {cssName} from "./css.mjs";
import {classify, deltaE2000, parseColor, sameValue} from "./lint.mjs";
import {tokenTypesFor} from "./scope.mjs";

const MERGE_COLOR = 3;
const MERGE_PX = 1;
const MERGE_RATIO = 0.05;
const BYTE = 255;
// 이미지 색: 채널마다 이 비트로 줄여 센 뒤 묶는다. 화면 캡처의 글자 가장자리 섞인 색은 비율이 작아 빠진다.
const IMAGE_BITS = 4;
const IMAGE_MERGE = 8;
const IMAGE_MIN_SHARE = 0.005;
const IMAGE_MAX = 8;

const ROLE_ORDER = ["text", "bg", "border", "accent", "space", "font", "radius", "weight", "duration"];
const GROUP = {
  space: "space",
  font: "font.size",
  radius: "radius",
  weight: "font.weight",
  duration: "duration"
};

/** 속성과 값 타입 → 용도. 뽑지 않을 것이면 null */
export function roleOf(property, type) {
  const p = property.trim().toLowerCase();
  if (type === "color") {
    if (p === "color" || p === "caret-color" || p === "text-decoration-color") return "text";
    if (p.startsWith("background")) return "bg";
    if (p.startsWith("border") || p.startsWith("outline") || p === "column-rule-color") return "border";
    return "accent";
  }
  if (type === "dimension") {
    if (p === "font-size") return "font";
    if (p.includes("radius")) return "radius";
    if (/^(padding|margin|gap|row-gap|column-gap)(-|$)/.test(p)) return "space";
    return null;
  }
  if (type === "fontWeight") return "weight";
  if (type === "duration") return "duration";
  return null;
}

const hex = rgb => rgb.map(c => Math.round(c).toString(16).padStart(2, "0")).join("");
const colorText = ({rgb, alpha}) => "#" + hex(rgb) + (alpha < 1 ? hex([alpha * BYTE]) : "");
const amountText = (type, amount) => {
  const n = Number(amount.toFixed(3));
  return type === "dimension" ? `${n}px` : type === "duration" ? `${n}ms` : String(n);
};

/**
 * 값 조각 하나의 용도와 비교 키. 뽑지 않을 조각이면 null.
 * @param {string} property @param {string} text 값 조각(lint.mjs lintValue 조각) @returns {object|null}
 */
export function pieceKey(property, text) {
  const info = classify(text, tokenTypesFor(property), new Set());
  if (!info) return null;
  const role = roleOf(property, info.type);
  if (!role) return null;
  if (info.type === "color") {
    if (!info.color) return null;
    const value = colorText(info.color);
    return {type: "color", role, key: "color:" + value, value, color: info.color};
  }
  if (info.amount === undefined) return null;
  const value = amountText(info.type, info.amount);
  return {type: info.type, role, key: `${role}:${value}`, value, amount: info.amount};
}

const near = (a, b) => {
  if (a.type === "color")
    return Math.abs(a.color.alpha - b.color.alpha) < 0.5 / BYTE && deltaE2000(a.color.rgb, b.color.rgb) <= MERGE_COLOR;
  const d = Math.abs(a.amount - b.amount);
  return a.type === "dimension" ? d <= Math.max(MERGE_PX, Math.abs(b.amount) * MERGE_RATIO) :
                                  d <= Math.abs(b.amount) * MERGE_RATIO;
};

/**
 * 토큰 후보. 같은 키는 세고, 비슷한 키는 많이 쓴 값을 대표로 묶는다. 색은 용도와 관계없이 하나로 묶고 많이 쓴 용도로
 * 이름을 붙인다(color.text, color.bg-2 …). 길이·굵기·시간은 용도마다 값으로 이름을 붙인다(space.16, font.size.14 …).
 * @param {{property: string, text: string, count?: number}[]} pieces 값 조각(findHardcoded 결과 등)
 * @param {{existing?: {name: string, path?: string, type: string, css: string, problem?: string}[]}} [options]
 *   existing: 프로젝트 토큰(같은 값이면 후보에서 뺀다, 이름이 겹치지 않게 한다)
 * @returns {{candidates: {path: string, name: string, type: string, role: string, value: string, count: number,
 *            members: {value: string, count: number}[], keys: string[]}[], covered: number}}
 */
export function extractCandidates(pieces, {existing = []} = {}) {
  const entries = new Map();
  for (const {property, text, count = 1} of pieces) {
    const piece = pieceKey(property, text);
    if (!piece) continue;
    const entry = entries.get(piece.key) ?? {...piece, count: 0, roles: {}};
    entry.count += count;
    entry.roles[piece.role] = (entry.roles[piece.role] ?? 0) + count;
    entries.set(piece.key, entry);
  }
  const usable = existing.filter(token => !token.problem && token.css);
  let covered = 0;
  const clusters = [];
  const sorted = [...entries.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  for (const entry of sorted) {
    if (usable.some(token => token.type === entry.type && sameValue(entry.type, entry.value, token.css))) {
      covered += entry.count;
      continue;
    }
    const home = clusters.find(
        c => c.type === entry.type && (c.type === "color" || c.role === entry.role) && near(entry, c.rep));
    if (home) {
      home.members.push(entry);
      home.count += entry.count;
      for (const [role, n] of Object.entries(entry.roles))
        home.roles[role] = (home.roles[role] ?? 0) + n;
    } else
      clusters.push({
        type: entry.type,
        role: entry.role,
        rep: entry,
        members: [entry],
        count: entry.count,
        roles: {...entry.roles}
      });
  }
  for (const c of clusters)
    if (c.type === "color") c.role = Object.entries(c.roles).sort((a, b) => b[1] - a[1])[0][0];

  const taken = new Set(existing.map(token => token.name ?? cssName(token.path)));
  const free = base => {
    let path = base;
    for (let n = 2; taken.has(cssName(path)); n++)
      path = `${base}-${n}`;
    taken.add(cssName(path));
    return path;
  };
  const roleIndex = {};
  const ordered = clusters.sort(
      (a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
          (a.type === "color" ? b.count - a.count : a.rep.amount - b.rep.amount));
  const candidates = ordered.map(c => {
    let base;
    if (c.type === "color") {
      roleIndex[c.role] = (roleIndex[c.role] ?? 0) + 1;
      base = `color.${c.role}` + (roleIndex[c.role] > 1 ? `-${roleIndex[c.role]}` : "");
    } else
      base = `${GROUP[c.role]}.${c.rep.value.replace(/(px|ms)$/, "").replace(".", "_").replace(/^-/, "n")}`;
    const path = free(base);
    return {
      path,
      name: cssName(path),
      type: c.type,
      role: c.role,
      value: c.rep.value,
      count: c.count,
      members: c.members.map(m => ({value: m.value, count: m.count})),
      keys: c.members.map(m => c.type === "color" ? m.key : `${c.role}:${m.value}`)
    };
  });
  return {candidates, covered};
}

/**
 * 값 조각을 바꿀 후보. 조각의 키가 후보 묶음에 들어 있으면 그 후보.
 * @param {string} property @param {string} text @param {{keys: string[]}[]} candidates
 */
export function candidateFor(property, text, candidates) {
  const piece = pieceKey(property, text);
  return piece ? candidates.find(c => c.keys.includes(piece.key)) ?? null : null;
}

/**
 * 이미지(RGBA 8비트)에서 많이 쓴 색. 반투명 픽셀은 빼고 채널을 줄여 센 뒤 비슷한 색을 묶는다.
 * @param {Uint8Array|Uint8ClampedArray} data @param {{max?: number}} [options]
 * @returns {{value: string, share: number}[]} 비율이 큰 순서
 */
export function imageColors(data, {max = IMAGE_MAX} = {}) {
  const shift = 8 - IMAGE_BITS;
  const bins = new Map();
  let total = 0;
  // 큰 이미지는 건너뛰며 센다(약 20만 픽셀)
  const step = Math.max(1, Math.floor(data.length / 4 / 200000));
  for (let i = 0; i < data.length; i += 4 * step) {
    if (data[i + 3] < 200) continue;
    const key = (data[i] >> shift) << 8 | (data[i + 1] >> shift) << 4 | (data[i + 2] >> shift);
    const bin = bins.get(key) ?? {n: 0, r: 0, g: 0, b: 0};
    bin.n++;
    bin.r += data[i];
    bin.g += data[i + 1];
    bin.b += data[i + 2];
    bins.set(key, bin);
    total++;
  }
  if (!total) return [];
  const groups = [];
  for (const bin of [...bins.values()].sort((a, b) => b.n - a.n)) {
    const rgb = [bin.r / bin.n, bin.g / bin.n, bin.b / bin.n];
    const home = groups.find(g => deltaE2000(rgb, g.rgb) <= IMAGE_MERGE);
    if (home)
      home.n += bin.n;
    else
      groups.push({rgb, n: bin.n});
  }
  return groups.filter(g => g.n / total >= IMAGE_MIN_SHARE)
      .slice(0, max)
      .map(g => ({value: "#" + hex(g.rgb), share: Number((g.n / total).toFixed(4))}));
}

const luminance = text => {
  const c = parseColor(text);
  const lin = v => (v /= BYTE) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return c ? 0.2126 * lin(c.rgb[0]) + 0.7152 * lin(c.rgb[1]) + 0.0722 * lin(c.rgb[2]) : 0;
};

/**
 * 이미지 색을 값 조각으로 바꾼다. 가장 많은 색은 배경, 배경과 명도 차가 가장 큰 색은 글자, 나머지는 강조로 본다.
 * extractCandidates에 그대로 넣는다. @param {{value: string, share: number}[]} colors @returns {object[]}
 */
export function imagePieces(colors) {
  if (!colors.length) return [];
  const [bg, ...rest] = colors;
  const text = rest.slice().sort(
      (a, b) =>
          Math.abs(luminance(b.value) - luminance(bg.value)) - Math.abs(luminance(a.value) - luminance(bg.value)))[0];
  const count = share => Math.max(1, Math.round(share * 100));
  return colors.map(c => ({
                      property: c === bg ? "background-color" :
                          c === text     ? "color" :
                                           "fill",
                      text: c.value,
                      count: count(c.share)
                    }));
}
