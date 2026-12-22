// edit.mjs — DTCG 토큰 문서(JSON 객체)를 고치는 계산과 입력 글 ↔ $value 변환. 파일 입출력은 부르는 쪽이 한다.
// 입력 글: 별칭은 `{경로}`, 색은 #hex, 크기는 16px·1rem, 시간은 200ms·0.2s, 곡선은 "0.2, 0, 0, 1",
// 글꼴은 쉼표로 나눈 목록, 그림자는 DTCG JSON 그대로.
import {aliasPath, TYPES} from "./dtcg.mjs";

const BYTE = 255;
const DIGITS = 4;
const fail = message => Object.assign(new Error(message), {code: 1});
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const round = value => Number(value.toFixed(DIGITS));
const NAME = /^[^{}.$][^{}.]*$/;

/** 토큰 경로가 쓸 수 있는 이름인지(점으로 나눈 칸마다 { } . 없음, $로 시작하지 않음) */
export const validPath = path =>
    typeof path === "string" && path.split(".").every(part => NAME.test(part.trim()) && part === part.trim());

function parseHex(text) {
  const hex = text.slice(1);
  if (!/^([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) return null;
  const full = hex.length <= 4 ? [...hex].map(c => c + c).join("") : hex;
  const bytes = full.match(/../g).map(pair => parseInt(pair, 16));
  const value = {
    colorSpace: "srgb",
    components: bytes.slice(0, 3).map(b => round(b / BYTE)),
    hex: "#" + full.slice(0, 6).toLowerCase()
  };
  if (bytes.length === 4) value.alpha = round(bytes[3] / BYTE);
  return value;
}

const number = text => {
  const value = Number(text);
  return text.trim() !== "" && Number.isFinite(value) ? value : null;
};

/**
 * 입력 글을 타입에 맞는 $value로 바꾼다. 별칭은 그대로 둔다.
 * @param {string} type @param {string} text @returns {any} @throws {Error} code 1: 읽지 못한 값
 */
export function parseInput(type, text) {
  const value = String(text ?? "").trim();
  if (aliasPath(value) !== null) return value;
  if (!TYPES.includes(type)) throw fail(`${type} 타입은 편집할 수 없습니다.`);
  let parsed = null;
  if (type === "color") parsed = value.startsWith("#") ? parseHex(value) : null;
  if (type === "dimension") {
    const match = /^(-?\d*\.?\d+)(px|rem)?$/.exec(value);
    if (match && (match[2] || Number(match[1]) === 0)) parsed = {value: Number(match[1]), unit: match[2] ?? "px"};
  }
  if (type === "duration") {
    const match = /^(\d*\.?\d+)(ms|s)$/.exec(value);
    if (match) parsed = {value: Number(match[1]), unit: match[2]};
  }
  if (type === "number") parsed = number(value);
  if (type === "fontWeight") {
    const weight = number(value);
    parsed = weight !== null && weight >= 1 && weight <= 1000 ? weight : null;
  }
  if (type === "fontFamily") {
    const names = value.split(",").map(name => name.trim().replace(/^(["'])(.*)\1$/, "$2")).filter(Boolean);
    parsed = names.length > 1 ? names : names[0] ?? null;
  }
  if (type === "cubicBezier") {
    const points = value.replace(/^cubic-bezier\(|\)$/g, "").split(",").map(number);
    parsed = points.length === 4 && points.every(p => p !== null) ? points : null;
  }
  if (type === "shadow") {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = null;
    }
  }
  if (parsed === null) throw fail(`${type} 값으로 읽지 못했습니다: ${value || "(빈 값)"}`);
  return parsed;
}

/**
 * $value를 입력 칸에 보일 글로 바꾼다. parseInput과 짝이 맞는다.
 * @param {string} type @param {any} raw @returns {string}
 */
export function formatInput(type, raw) {
  if (typeof raw === "string") return raw;
  if (type === "color" && isObject(raw) && raw.colorSpace === "srgb" && Array.isArray(raw.components)) {
    const bytes = [...raw.components, ...(raw.alpha === undefined || raw.alpha === 1 ? [] : [raw.alpha])];
    if (bytes.every(c => typeof c === "number"))
      return "#" + bytes.map(c => Math.round(c * BYTE).toString(16).padStart(2, "0")).join("");
  }
  if ((type === "dimension" || type === "duration") && isObject(raw)) return `${raw.value}${raw.unit}`;
  if (type === "fontFamily" && Array.isArray(raw)) return raw.join(", ");
  if (type === "cubicBezier" && Array.isArray(raw)) return raw.join(", ");
  if (typeof raw === "number") return String(raw);
  return JSON.stringify(raw);
}

// ---------- 문서 고치기 ----------

const parts = path => path.split(".");

/** 경로의 토큰 노드(없으면 null) */
export function findToken(doc, path) {
  let node = doc;
  for (const key of parts(path)) {
    if (!isObject(node) || !isObject(node[key])) return null;
    node = node[key];
  }
  return "$value" in node ? node : null;
}

/** 경로 위 그룹들이 물려주는 $type */
function inheritedType(doc, path) {
  let node = doc, type = null;
  for (const key of parts(path).slice(0, -1)) {
    if (typeof node.$type === "string") type = node.$type;
    node = node[key];
    if (!isObject(node)) return type;
  }
  return typeof node.$type === "string" ? node.$type : type;
}

/**
 * 토큰 값을 쓴다. 없으면 그룹을 만들며 새로 넣는다. 물려받는 $type이 다르면 토큰에 $type을 적는다.
 * @param {object} doc @param {string} path @param {any} value @param {string} type
 * @throws {Error} code 1: 경로가 그룹이거나 토큰 아래를 가리킴
 */
export function setToken(doc, path, value, type) {
  if (!validPath(path)) throw fail(`토큰 이름으로 쓸 수 없습니다: ${path}`);
  const keys = parts(path);
  let node = doc;
  for (const key of keys.slice(0, -1)) {
    if (node[key] === undefined) node[key] = {};
    if (!isObject(node[key]) || "$value" in node[key]) throw fail(`${path}: 토큰 아래에는 토큰을 둘 수 없습니다.`);
    node = node[key];
  }
  const last = keys.at(-1);
  const existing = node[last];
  if (isObject(existing) && !("$value" in existing) && Object.keys(existing).some(key => !key.startsWith("$")))
    throw fail(`${path}는 그룹입니다.`);
  const token = isObject(existing) ? existing : {};
  token.$value = value;
  const inherited = inheritedType(doc, path);
  if (type && inherited !== type && token.$type === undefined) token.$type = type;
  node[last] = token;
}

/** 토큰을 지운다. 비게 된 그룹도 지운다. @returns {boolean} 지웠는지 */
export function removeToken(doc, path) {
  const keys = parts(path), chain = [doc];
  for (const key of keys.slice(0, -1)) {
    const next = chain.at(-1)[key];
    if (!isObject(next)) return false;
    chain.push(next);
  }
  if (!findToken(doc, path)) return false;
  delete chain.at(-1)[keys.at(-1)];
  for (let i = chain.length - 1; i > 0; i--) {
    if (Object.keys(chain[i]).some(key => !key.startsWith("$"))) break;
    delete chain[i - 1][keys[i - 1]];
  }
  return true;
}

/** 토큰을 새 경로로 옮긴다. 물려받던 $type은 토큰에 적어 둔다. @returns {boolean} 옮겼는지 */
export function moveToken(doc, from, to) {
  const token = findToken(doc, from);
  if (!token) return false;
  if (!validPath(to)) throw fail(`토큰 이름으로 쓸 수 없습니다: ${to}`);
  if (findToken(doc, to)) throw fail(`${to} 토큰이 이미 있습니다.`);
  const type = token.$type ?? inheritedType(doc, from);
  const {$value, $type, ...rest} = structuredClone(token);
  removeToken(doc, from);
  setToken(doc, to, $value, type);
  Object.assign(findToken(doc, to), rest);
  return true;
}

/**
 * 값 속 `{from}` 별칭을 `{to}`로 바꾼다(그림자 색처럼 객체 안 별칭 포함). to가 null이면 세기만 한다.
 * @param {object} doc @param {string} from @param {string|null} to @returns {number} 찾은 별칭 수
 */
export function replaceAliases(doc, from, to) {
  let count = 0;
  const visit = value => {
    if (typeof value === "string") {
      if (aliasPath(value) !== from) return value;
      count++;
      return to === null ? value : `{${to}}`;
    }
    if (Array.isArray(value)) return value.map(visit);
    if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, visit(item)]));
    return value;
  };
  const walk = node => {
    if (!isObject(node)) return;
    if ("$value" in node) {
      node.$value = visit(node.$value);
      return;
    }
    for (const [key, child] of Object.entries(node))
      if (!key.startsWith("$")) walk(child);
  };
  walk(doc);
  return count;
}
