// token-block.mjs — 문서에 함께 저장하는 라이브러리 토큰 블록. 입출력 없는 계산만 둔다.
//
// 저장한 문서는 <head> 맨 앞에 <style data-webd-tokens>를 둔다. 안쪽은 @layer webd-tokens로 감싸
// 문서 자체 CSS(레이어 없음)가 같은 이름 토큰을 덮을 수 있게 한다. 프로젝트 밖에서 단독으로 열어도 같은 모양이 된다.
// 편집기는 이 블록을 편집 대상(<style> 목록)에서 빼고, 미리보기에는 따로 붙인다(ui/token-sheet.mjs).

export const TOKEN_ATTR = "data-webd-tokens";
export const TOKEN_LAYER = "webd-tokens";
const OPEN = `<style ${TOKEN_ATTR}>`;
const BLOCK = new RegExp(`<style ${TOKEN_ATTR}>([\\s\\S]*?)</style>\\n?`);
const HEAD = /<head(?:\s[^>]*)?>/i;
const HTML = /<html(?:\s[^>]*)?>/i;

/** 해석한 스타일시트를 블록 안쪽 글로. 비었으면 빈 글. @param {string} css */
export const layerCss = css => (css.trim() ? `@layer ${TOKEN_LAYER} {\n${css.replace(/^(?=.)/gm, "  ")}}\n` : "");

/**
 * 문서에서 토큰 블록을 뺀다.
 * @param {string} html @returns {{html: string, css: string}} css는 블록 안쪽 글(없으면 "")
 */
export function stripTokenBlock(html) {
  const match = BLOCK.exec(html);
  if (!match) return {html, css: ""};
  return {html: html.slice(0, match.index) + html.slice(match.index + match[0].length), css: match[1]};
}

/**
 * 블록이 없는 문서에 토큰 블록을 넣는다. css가 비면 그대로 둔다. stripTokenBlock과 짝이 맞는다.
 * @param {string} html @param {string} css 블록 안쪽 글 @returns {string}
 */
export function withTokenBlock(html, css) {
  const clean = stripTokenBlock(html).html;
  if (!css) return clean;
  const block = `${OPEN}${css}</style>\n`;
  const head = HEAD.exec(clean);
  if (head) return insertAt(clean, head.index + head[0].length, block);
  const root = HTML.exec(clean);
  if (root) return insertAt(clean, root.index + root[0].length, `<head>${block}</head>`);
  return block + clean;
}

const insertAt = (text, at, part) => text.slice(0, at) + part + text.slice(at);

const DECLARED = /(--[\w-]+)\s*:/g;
const STYLE = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;

/**
 * 문서 자체 <style>이 다시 정의해 라이브러리 토큰을 덮는 변수 이름. 토큰 블록 안은 보지 않는다.
 * @param {string} html @param {string} css 토큰 블록 안쪽 글 @returns {string[]} 이름순
 */
export function shadowedTokens(html, css) {
  const tokens = new Set([...css.matchAll(DECLARED)].map(match => match[1]));
  const own = new Set();
  for (const [, body] of stripTokenBlock(html).html.matchAll(STYLE))
    for (const [, name] of body.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(DECLARED))
      if (tokens.has(name)) own.add(name);
  return [...own].sort();
}

/**
 * 문서에 넣을 토큰 글을 정한다. 라이브러리 토큰을 읽지 못했거나(프로젝트 밖·파일 깨짐) 토큰 파일이 없으면 저장된 블록을 그대로 쓴다.
 * @param {{files: string[], css: string, problems: {path: string}[]}|null} project loadProjectTokens 결과 또는 null
 * @param {string} stored 문서에 저장돼 있던 블록 안쪽 글
 * @returns {{css: string, stored: string, project: boolean, kept: boolean, problems: object[]}}
 *   kept는 라이브러리 토큰 대신 저장된 블록을 유지했다는 뜻
 */
export function effectiveTokens(project, stored) {
  if (!project) return {css: stored, stored, project: false, kept: false, problems: []};
  const broken = project.problems.some(problem => !problem.path);
  const kept = broken || !project.files.length;
  return {css: kept ? stored : layerCss(project.css), stored, project: true, kept: broken, problems: project.problems};
}
