// hardcode.mjs — 문서 <style> 원문에서 토큰 밖 값의 위치를 찾고 같은 값 토큰으로 바꾼다.
// 편집기 토큰 패널(브라우저)과 CLI tokens lint·fix(Node)가 함께 쓴다. 값 판정은 공용 tools/tokens/lint.mjs의
// 모듈을 넘겨받는다(브라우저와 Node의 import 경로가 달라서). 끈 선언(주석)과 사용자 정의 속성은 보지 않는다.
// 문서 :root의 사용자 정의 속성은 findLocalTokens가 따로 본다(라이브러리 토큰과 중복이면 지우기, 없으면 옮기기).
import {lineOf, parseCss, setDecl, splitSelectors} from "./css-model.mjs";

/**
 * @param {string[]} styles 문서 <style> 원문(토큰 블록 뺀 것)
 * @param {object[]} tokens 토큰 후보(project-tokens.mjs tokenChoices)
 * @param {{lintValue: Function}} lint 공용 tools/tokens/lint.mjs
 * @param {{allow?: string[]}} [options] 프로젝트 허용 값
 * @returns {{block: number, selector: string, property: string, value: string, line: number, start: number, end: number,
 *            text: string, type: string, match: string, candidates: object[]}[]} start·end는 그 블록 원문 안 위치
 */
export function findHardcoded(styles, tokens, lint, options = {}) {
  const found = [];
  styles.forEach((text, block) => {
    for (const rule of parseCss(text).rules)
      for (const decl of rule.decls) {
        if (decl.disabled || decl.name.startsWith("--")) continue;
        const colon = text.indexOf(":", decl.start);
        let at = colon + 1;
        while (/\s/.test(text[at] ?? ""))
          at++;
        if (colon < 0 || text.slice(at, at + decl.value.length) !== decl.value) continue;
        for (const hit of lint.lintValue(decl.name, decl.value, tokens, options))
          found.push({
            block,
            selector: rule.selector,
            property: decl.name,
            value: decl.value,
            line: lineOf(text, decl.start),
            ...hit,
            start: at + hit.start,
            end: at + hit.end,
          });
      }
  });
  return found;
}

/**
 * 고른 항목을 첫 후보 토큰의 var()로 바꾼 새 원문. 뒤에서부터 바꿔 앞 위치가 어긋나지 않는다.
 * @param {string[]} styles @param {{block: number, start: number, end: number, candidates: {name: string}[]}[]} hits
 * @returns {string[]}
 */
export function replaceHardcoded(styles, hits) {
  const next = styles.slice();
  const sorted = hits.filter(hit => hit.candidates[0]).sort((a, b) => b.block - a.block || b.start - a.start);
  for (const hit of sorted) {
    const text = next[hit.block];
    next[hit.block] = text.slice(0, hit.start) + `var(${hit.candidates[0].name})` + text.slice(hit.end);
  }
  return next;
}

const isRoot = rule => !rule.media.length && splitSelectors(rule.selector).every(p => p === ":root" || p === "html");

/**
 * CSS 변수 이름을 토큰 경로로. 이미 있는 그룹(`color`·`space` 등)으로 시작하면 그 그룹 아래, 아니면 한 칸.
 * `--color-brand` + 그룹 color → `color.brand`. @param {string} name @param {string[]} paths 있는 토큰 경로
 */
export function tokenPathFor(name, paths) {
  const bare = name.replace(/^--/, "");
  const groups =
      new Set(paths.flatMap(path => path.split(".").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("."))));
  const head = [...groups]
                   .filter(group => bare.startsWith(group.split(".").join("-") + "-"))
                   .sort((a, b) => b.length - a.length)[0];
  return head ? head + "." + bare.slice(head.split(".").join("-").length + 1) : bare;
}

/**
 * 문서 :root(미디어 조건 없는 규칙)의 사용자 정의 속성을 라이브러리 토큰과 견준다.
 * kind: duplicate(이름·값이 같고 모드마다 같은 토큰 → 지워도 화면 그대로), move(프로젝트에 없고 타입을 알 수 있음 →
 * 라이브러리 토큰으로 옮기기), differs(이름은 같고 값이나 모드가 다름 → 문서 값이 이김, 알림만)
 * @param {string[]} styles @param {object[]} tokens tokenChoices 결과(path 포함)
 * @param {{inferToken: Function, sameValue: Function}} lint
 * @returns {{block: number, line: number, name: string, value: string, kind: string, type: string|null, text: string|null,
 *            path: string|null, decl: object}[]}
 */
export function findLocalTokens(styles, tokens, lint) {
  const byName = new Map(tokens.map(token => [token.name, token]));
  const paths = tokens.map(token => token.path).filter(Boolean);
  const found = [];
  styles.forEach((text, block) => {
    for (const rule of parseCss(text).rules) {
      if (!isRoot(rule)) continue;
      for (const decl of rule.decls) {
        if (decl.disabled || !decl.name.startsWith("--")) continue;
        const line = lineOf(text, decl.start);
        const base = {block, line, name: decl.name, value: decl.value, decl};
        const token = byName.get(decl.name);
        if (token) {
          const same =
              !token.problem && token.css && !token.varies && lint.sameValue(token.type, decl.value, token.css);
          found.push({...base, kind: same ? "duplicate" : "differs", type: token.type, text: null, path: token.path});
          continue;
        }
        const guess = lint.inferToken(decl.value);
        if (guess) found.push({...base, kind: "move", ...guess, path: tokenPathFor(decl.name, paths)});
      }
    }
  });
  return found;
}

/**
 * 고른 :root 선언을 지운 새 원문(줄이 비면 줄째). 뒤에서부터 지운다.
 * @param {string[]} styles @param {{block: number, decl: object}[]} items @returns {string[]}
 */
export function removeLocalTokens(styles, items) {
  const next = styles.slice();
  for (const item of items.slice().sort((a, b) => b.block - a.block || b.decl.start - a.decl.start))
    next[item.block] = setDecl(next[item.block], item.decl, "", "");
  return next;
}
