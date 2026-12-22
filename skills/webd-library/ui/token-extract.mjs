// token-extract.mjs — 문서 CSS에서 토큰 후보를 뽑고, 승인한 후보로 값을 var()로 바꾼다.
// 편집기 토큰 탭 "토큰 뽑기"(브라우저)와 CLI tokens extract(Node)가 함께 쓴다. 값 읽기는 hardcode.mjs와 같고,
// 묶기·이름 붙이기는 공용 tools/tokens/extract.mjs가 한다(브라우저와 Node의 import 경로가 달라 모듈을 넘겨받는다).
import {findHardcoded, replaceHardcoded} from "./hardcode.mjs";

/**
 * @param {string[][]} sources 문서마다 <style> 원문 목록 @param {object[]} tokens 라이브러리 토큰(tokenChoices)
 * @param {{lint: object, extract: object}} modules
 * @param {{allow?: string[], extra?: object[]}} [options] extra: 더 넣을 값 조각(이미지 색, extract.imagePieces)
 * @returns {{candidates: object[], covered: number}}
 */
export function extractFromStyles(sources, tokens, {lint, extract}, {allow = [], extra = []} = {}) {
  const pieces = sources.flatMap(styles => findHardcoded(styles, [], lint, {allow}))
                     .map(hit => ({property: hit.property, text: hit.text}));
  return extract.extractCandidates([...pieces, ...extra], {existing: tokens});
}

/**
 * 승인한 후보의 값 조각을 그 후보의 var()로 바꾼 새 원문과 바꾼 수. 허용 값은 후보를 셀 때처럼 바꾸지 않는다.
 * @param {string[]} styles @param {object[]} candidates @param {{lint: object, extract: object}} modules
 * @param {{allow?: string[]}} [options] 프로젝트 허용 값(webd.lint.json)
 * @returns {{styles: string[], count: number}}
 */
export function replaceExtracted(styles, candidates, {lint, extract}, {allow = []} = {}) {
  const hits = findHardcoded(styles, [], lint, {allow})
                   .map(hit => ({...hit, target: extract.candidateFor(hit.property, hit.text, candidates)}))
                   .filter(hit => hit.target)
                   .map(hit => ({...hit, candidates: [{name: hit.target.name}]}));
  return {styles: hits.length ? replaceHardcoded(styles, hits) : styles, count: hits.length};
}
