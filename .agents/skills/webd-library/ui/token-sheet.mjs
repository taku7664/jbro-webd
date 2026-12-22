// token-sheet.mjs — 라이브러리 토큰과 컴포넌트 마스터 CSS를 미리보기 문서에 붙인다.
// 편집 대상인 <style> 목록에 섞이지 않도록 <style> 대신 adoptedStyleSheets를 쓴다.
// 둘 다 @layer(webd-tokens, webd-components)로 감싸 오므로 문서 자체 CSS가 덮는다(저장 파일과 같은 우선순위).

const sheets = new WeakMap();
const ORDER = ["tokens", "components", "view"];

function applySheet(doc, key, css) {
  const Sheet = doc?.defaultView?.CSSStyleSheet;
  if (!Sheet) return;
  let own = sheets.get(doc);
  if (!own) {
    own = {};
    sheets.set(doc, own);
  }
  if (!own[key]) {
    own[key] = new Sheet();
    const mine = new Set(Object.values(own));
    // 레이어 순서(토큰 → 컴포넌트)가 저장 파일과 같도록 우리 시트를 정한 순서로 앞에 둔다
    doc.adoptedStyleSheets =
        [...ORDER.map(k => own[k]).filter(Boolean), ...doc.adoptedStyleSheets.filter(sheet => !mine.has(sheet))];
  }
  own[key].replaceSync(css || "");
}

/**
 * 편집기 보기 설정. 고대비 모드에서도 캔버스는 디자인 그대로의 색을 보인다(편집기 둘레만 시스템 색).
 * @param {Document|null|undefined} doc 미리보기 문서
 */
export const applyViewSheet = doc => applySheet(doc, "view", ":root { forced-color-adjust: none; }");

/** @param {Document|null|undefined} doc 미리보기 문서 @param {string} css 토큰 블록 안쪽 글 */
export const applyTokenSheet = (doc, css) => applySheet(doc, "tokens", css);

/** @param {Document|null|undefined} doc 미리보기 문서 @param {string} css 컴포넌트 블록 안쪽 글 */
export const applyComponentSheet = (doc, css) => applySheet(doc, "components", css);
