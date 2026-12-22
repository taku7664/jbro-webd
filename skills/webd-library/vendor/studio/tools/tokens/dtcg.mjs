// dtcg.mjs — DTCG(Design Tokens Format Module 2025.10) 토큰 문서를 읽어 별칭을 푼다. 입출력 없는 계산만 둔다.
// 오류를 던지지 않고 토큰마다 문제(problems)를 단다. 문제가 있는 토큰은 값이 null이고 나머지는 그대로 쓸 수 있다.

/** 이 해석기가 값으로 바꿀 수 있는 타입 */
export const TYPES = ["color", "dimension", "fontFamily", "fontWeight", "number", "duration", "cubicBezier", "shadow"];

/** 문제 코드 */
export const PROBLEMS = {
  noType: "no-type",
  unsupportedType: "unsupported-type",
  unsupportedFeature: "unsupported-feature",
  badValue: "bad-value",
  missingRef: "missing-ref",
  cycle: "cycle",
  typeMismatch: "type-mismatch",
  badName: "bad-name",
};

const ALIAS = /^\{([^{}]+)\}$/;
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * 토큰 문서(JSON 객체)를 경로별 토큰으로 편다. 그룹의 `$type`은 안쪽 토큰이 물려받는다.
 * @param {object} doc DTCG 문서
 * @param {string} [source] 문제에 적을 출처(파일 이름 등)
 * @returns {{tokens: Map<string, {path: string, type: string|null, raw: any, description?: string, source?: string}>,
 *   problems: {path: string, code: string, message: string, source?: string}[]}}
 */
export function flattenTokens(doc, source) {
  const tokens = new Map(), problems = [];
  const report = (path, code, message) => problems.push({path, code, message, source});
  function walk(node, path, inherited) {
    if (!isObject(node)) {
      report(path.join("."), PROBLEMS.badValue, "그룹이나 토큰이 아닙니다.");
      return;
    }
    if ("$extends" in node) report(path.join("."), PROBLEMS.unsupportedFeature, "$extends는 아직 지원하지 않습니다.");
    const type = typeof node.$type === "string" ? node.$type : inherited;
    if ("$value" in node || "$ref" in node) {
      const name = path.join(".");
      if ("$ref" in node && !("$value" in node)) {
        report(name, PROBLEMS.unsupportedFeature, "$ref 참조는 아직 지원하지 않습니다. {경로} 별칭을 쓰세요.");
        return;
      }
      tokens.set(name, {path: name, type: type ?? null, raw: node.$value, description: node.$description, source});
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith("$")) continue;
      if (/[{}.]/.test(key)) {
        report([...path, key].join("."), PROBLEMS.badName, "이름에 { } . 를 쓸 수 없습니다.");
        continue;
      }
      walk(child, [...path, key], type);
    }
  }
  walk(doc, [], null);
  return {tokens, problems};
}

/** 별칭 문자열이면 가리키는 경로, 아니면 null. @param {any} value @returns {string|null} */
export const aliasPath = value => (typeof value === "string" ? value.match(ALIAS)?.[1] ?? null : null);

/**
 * 펼친 토큰들의 별칭을 끝까지 따라가 값을 정한다. 뒤 세트가 앞 세트를 덮는 것은 부르는 쪽이 Map에 넣는 순서로 정한다.
 * 값 전체가 별칭인 토큰은 대상의 타입을 물려받고, 적힌 타입과 다르면 불일치로 본다. 그림자 색처럼 값 안의 별칭도 푼다.
 * @param {Map<string, {path: string, type: string|null, raw: any, source?: string}>} tokens
 * @returns {Map<string, {path: string, type: string|null, value: any, aliasOf: string|null,
 *   problems: {code: string, message: string}[], source?: string, raw: any, description?: string}>}
 *   raw는 파일에 적힌 $value 그대로
 */
export function resolveTokens(tokens) {
  const out = new Map(), visiting = new Set();

  function resolve(path) {
    if (out.has(path)) return out.get(path);
    const token = tokens.get(path);
    const result = {
      path,
      type: token.type,
      value: null,
      aliasOf: aliasPath(token.raw),
      problems: [],
      source: token.source,
      raw: token.raw,
      description: token.description
    };
    visiting.add(path);
    const value = valueOf(token.raw, result, true);
    visiting.delete(path);
    if (!result.problems.length) {
      if (!result.type)
        result.problems.push({code: PROBLEMS.noType, message: "$type이 없습니다."});
      else if (!TYPES.includes(result.type))
        result.problems.push(
            {code: PROBLEMS.unsupportedType, message: `${result.type} 타입은 아직 지원하지 않습니다.`});
      else {
        const bad = checkValue(result.type, value);
        if (bad) result.problems.push({code: PROBLEMS.badValue, message: bad});
      }
    }
    if (!result.problems.length) result.value = value;
    out.set(path, result);
    return result;
  }

  function follow(target, result) {
    if (!tokens.has(target)) {
      result.problems.push({code: PROBLEMS.missingRef, message: `{${target}} 토큰이 없습니다.`});
      return null;
    }
    if (visiting.has(target)) {
      result.problems.push({code: PROBLEMS.cycle, message: `{${target}}에서 별칭이 순환합니다.`});
      return null;
    }
    const ref = resolve(target);
    if (!ref.problems.length) return ref;
    result.problems.push({code: ref.problems[0].code, message: `{${target}}: ${ref.problems[0].message}`});
    return null;
  }

  function valueOf(raw, result, whole) {
    const target = aliasPath(raw);
    if (target !== null) {
      const ref = follow(target, result);
      if (!ref) return null;
      if (whole && result.type && result.type !== ref.type) {
        result.problems.push(
            {code: PROBLEMS.typeMismatch, message: `${result.type} 토큰이 ${ref.type} 토큰 {${target}}을 가리킵니다.`});
        return null;
      }
      if (whole) result.type = ref.type;
      return ref.value;
    }
    if (Array.isArray(raw)) return raw.map(item => valueOf(item, result, false));
    if (isObject(raw)) return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, valueOf(v, result, false)]));
    return raw;
  }

  for (const path of tokens.keys())
    resolve(path);
  return out;
}

/** 타입에 맞는 값인지. 맞으면 null, 아니면 이유. @param {string} type @param {any} value @returns {string|null} */
export function checkValue(type, value) {
  const num = v => typeof v === "number" && Number.isFinite(v);
  const measure = (v, units) => isObject(v) && num(v.value) && units.includes(v.unit);
  switch (type) {
    case "color":
      if (!isObject(value) || typeof value.colorSpace !== "string" || !Array.isArray(value.components))
        return "색은 {colorSpace, components} 객체여야 합니다.";
      if (!value.components.every(c => num(c) || c === "none")) return "색 성분은 숫자나 \"none\"이어야 합니다.";
      return value.alpha === undefined || num(value.alpha) ? null : "alpha는 숫자여야 합니다.";
    case "dimension":
      return measure(value, ["px", "rem"]) ? null : "크기는 {value, unit: px|rem}이어야 합니다.";
    case "duration":
      return measure(value, ["ms", "s"]) ? null : "시간은 {value, unit: ms|s}이어야 합니다.";
    case "number":
      return num(value) ? null : "숫자여야 합니다.";
    case "fontWeight":
      return num(value) || typeof value === "string" ? null : "글자 굵기는 숫자나 이름이어야 합니다.";
    case "fontFamily":
      return typeof value === "string" || (Array.isArray(value) && value.every(v => typeof v === "string")) ?
          null :
          "글꼴은 이름이나 이름 목록이어야 합니다.";
    case "cubicBezier":
      return Array.isArray(value) && value.length === 4 && value.every(num) ? null : "곡선은 숫자 4개여야 합니다.";
    case "shadow": {
      const layers = Array.isArray(value) ? value : [value];
      for (const layer of layers) {
        if (!isObject(layer)) return "그림자는 객체나 객체 목록이어야 합니다.";
        if (checkValue("color", layer.color)) return "그림자 색: " + checkValue("color", layer.color);
        for (const key of ["offsetX", "offsetY", "blur", "spread"])
          if (layer[key] !== undefined && checkValue("dimension", layer[key]))
            return `그림자 ${key}는 크기여야 합니다.`;
      }
      return null;
    }
    default:
      return null;
  }
}
