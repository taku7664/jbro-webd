// section-blocks.mjs — 내장 섹션 블록(히어로·기능·요금표·후기·질문·행동 유도·머리글·바닥글). 편집기 블록 목록과 CLI blocks가 함께 쓴다.
// CSS는 시작 토큰(tokens init) 이름을 var()로 쓰고, 토큰이 없어도 보이도록 기본값을 함께 적는다.
// 클래스는 sb- 접두어라 문서의 기존 규칙과 겹치지 않는다. 넣을 때는 없는 CSS 블록만 문서 끝 <style>에 더한다.
import {mergeCss} from "./structure.mjs";

const T = {
  bg: "var(--color-bg, #fff)",
  surface: "var(--color-surface, #f6f7f9)",
  border: "var(--color-border, #d9dce1)",
  text: "var(--color-text, #1c2024)",
  muted: "var(--color-text-muted, #60646c)",
  action: "var(--color-action, #2f6feb)",
  onAction: "var(--color-on-action, #fff)",
  radius: "var(--radius-md, 8px)",
  radiusLg: "var(--radius-lg, 12px)",
  s2: "var(--space-2, 8px)",
  s3: "var(--space-3, 12px)",
  s4: "var(--space-4, 16px)",
  s5: "var(--space-5, 24px)",
  s6: "var(--space-6, 32px)",
  s7: "var(--space-7, 48px)",
  s8: "var(--space-8, 64px)",
  heading: "var(--font-size-4xl, 36px)",
  title: "var(--font-size-2xl, 24px)",
  body: "var(--font-size-md, 16px)",
  small: "var(--font-size-sm, 14px)",
  bold: "var(--font-weight-bold, 700)",
  shadow: "var(--shadow-md, 0 4px 12px rgb(0 0 0 / .12))"
};
const BUTTON = `.sb-button { display: inline-flex; align-items: center; justify-content: center; padding: ${T.s3} ${
    T.s5}; border: 0; border-radius: ${T.radius}; background: ${T.action}; color: ${
    T.onAction}; font: inherit; font-weight: ${T.bold}; text-decoration: none; }
.sb-button-quiet { background: transparent; color: ${T.action}; box-shadow: inset 0 0 0 1px ${T.border}; }`;

export const BLOCKS = [
  {
    id: "header",
    name: "머리글",
    html:
        `<header class="sb-header"><a class="sb-logo" href="#">브랜드</a><nav class="sb-nav"><a href="#">기능</a><a href="#">요금</a><a href="#">문의</a></nav><a class="sb-button" href="#">시작하기</a></header>`,
    css: `.sb-header { display: flex; align-items: center; gap: ${T.s5}; padding: ${T.s4} ${
        T.s6}; border-bottom: 1px solid ${T.border}; background: ${T.bg}; }
.sb-logo { color: ${T.text}; font-weight: ${T.bold}; text-decoration: none; }
.sb-nav { display: flex; gap: ${T.s5}; margin-inline-start: auto; }
.sb-nav a { color: ${T.muted}; text-decoration: none; }
${BUTTON}`
  },
  {
    id: "hero",
    name: "히어로",
    html:
        `<section class="sb-hero"><p class="sb-eyebrow">새 소식</p><h1 class="sb-hero-title">한 문장으로 말하는 제품의 가치</h1><p class="sb-hero-lead">누가, 무엇을, 왜 더 쉽게 하는지 두 줄 안으로 설명해요.</p><div class="sb-actions"><a class="sb-button" href="#">무료로 시작</a><a class="sb-button sb-button-quiet" href="#">더 알아보기</a></div></section>`,
    css: `.sb-hero { display: grid; justify-items: center; gap: ${T.s4}; padding: ${T.s8} ${T.s6}; background: ${
        T.bg}; color: ${T.text}; text-align: center; }
.sb-eyebrow { margin: 0; color: ${T.action}; font-size: ${T.small}; font-weight: ${T.bold}; }
.sb-hero-title { max-width: 18ch; margin: 0; font-size: ${T.heading}; line-height: 1.2; }
.sb-hero-lead { max-width: 48ch; margin: 0; color: ${T.muted}; font-size: ${T.body}; }
.sb-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: ${T.s3}; margin-top: ${T.s3}; }
${BUTTON}`
  },
  {
    id: "features",
    name: "기능 소개",
    html:
        `<section class="sb-features"><h2 class="sb-section-title">무엇이 달라지나요</h2><div class="sb-feature-grid"><article class="sb-feature"><h3>빠르게</h3><p>설명 한두 줄.</p></article><article class="sb-feature"><h3>정확하게</h3><p>설명 한두 줄.</p></article><article class="sb-feature"><h3>함께</h3><p>설명 한두 줄.</p></article></div></section>`,
    css: `.sb-features { display: grid; gap: ${T.s6}; padding: ${T.s8} ${T.s6}; background: ${T.bg}; color: ${T.text}; }
.sb-section-title { margin: 0; font-size: ${T.title}; text-align: center; }
.sb-feature-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: ${T.s5}; }
.sb-feature { padding: ${T.s5}; border: 1px solid ${T.border}; border-radius: ${T.radiusLg}; background: ${T.surface}; }
.sb-feature h3 { margin: 0 0 ${T.s2}; font-size: ${T.body}; }
.sb-feature p { margin: 0; color: ${T.muted}; font-size: ${T.small}; }`
  },
  {
    id: "pricing",
    name: "요금표",
    html:
        `<section class="sb-pricing"><h2 class="sb-section-title">요금</h2><div class="sb-plans"><article class="sb-plan"><h3>기본</h3><p class="sb-price">0원<span>/월</span></p><ul><li>프로젝트 1개</li><li>기본 지원</li></ul><a class="sb-button sb-button-quiet" href="#">시작하기</a></article><article class="sb-plan sb-plan-featured"><h3>프로</h3><p class="sb-price">9,900원<span>/월</span></p><ul><li>프로젝트 무제한</li><li>우선 지원</li></ul><a class="sb-button" href="#">시작하기</a></article><article class="sb-plan"><h3>팀</h3><p class="sb-price">29,000원<span>/월</span></p><ul><li>멤버 10명</li><li>관리 기능</li></ul><a class="sb-button sb-button-quiet" href="#">문의하기</a></article></div></section>`,
    css: `.sb-pricing { display: grid; gap: ${T.s6}; padding: ${T.s8} ${T.s6}; background: ${T.bg}; color: ${T.text}; }
.sb-section-title { margin: 0; font-size: ${T.title}; text-align: center; }
.sb-plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: ${
        T.s5}; align-items: start; }
.sb-plan { display: grid; gap: ${T.s4}; padding: ${T.s6}; border: 1px solid ${T.border}; border-radius: ${
        T.radiusLg}; background: ${T.bg}; }
.sb-plan-featured { border-color: ${T.action}; box-shadow: ${T.shadow}; }
.sb-plan h3 { margin: 0; font-size: ${T.body}; }
.sb-price { margin: 0; font-size: ${T.title}; font-weight: ${T.bold}; }
.sb-price span { color: ${T.muted}; font-size: ${T.small}; font-weight: normal; }
.sb-plan ul { display: grid; gap: ${T.s2}; margin: 0; padding: 0; list-style: none; color: ${T.muted}; font-size: ${
        T.small}; }
${BUTTON}`
  },
  {
    id: "testimonial",
    name: "후기",
    html:
        `<section class="sb-quote"><blockquote><p>“쓰기 시작한 뒤로 회의가 절반으로 줄었어요.”</p><footer>김하나 · 프로덕트 매니저</footer></blockquote></section>`,
    css: `.sb-quote { padding: ${T.s8} ${T.s6}; background: ${T.surface}; color: ${T.text}; }
.sb-quote blockquote { max-width: 40rem; margin: 0 auto; text-align: center; }
.sb-quote p { margin: 0 0 ${T.s4}; font-size: ${T.title}; line-height: 1.4; }
.sb-quote footer { color: ${T.muted}; font-size: ${T.small}; }`
  },
  {
    id: "faq",
    name: "자주 묻는 질문",
    html:
        `<section class="sb-faq"><h2 class="sb-section-title">자주 묻는 질문</h2><details><summary>무료로 써 볼 수 있나요?</summary><p>답변 한두 줄.</p></details><details><summary>언제든 해지할 수 있나요?</summary><p>답변 한두 줄.</p></details></section>`,
    css: `.sb-faq { display: grid; gap: ${T.s3}; max-width: 44rem; margin: 0 auto; padding: ${T.s8} ${T.s6}; color: ${
        T.text}; }
.sb-section-title { margin: 0; font-size: ${T.title}; text-align: center; }
.sb-faq details { padding: ${T.s4} ${T.s5}; border: 1px solid ${T.border}; border-radius: ${T.radius}; background: ${
        T.bg}; }
.sb-faq summary { font-weight: ${T.bold}; cursor: pointer; }
.sb-faq details p { margin: ${T.s2} 0 0; color: ${T.muted}; }`
  },
  {
    id: "cta",
    name: "행동 유도",
    html:
        `<section class="sb-cta"><h2>지금 바로 시작하세요</h2><p>카드 등록 없이 14일 동안 써 볼 수 있어요.</p><a class="sb-button" href="#">무료로 시작</a></section>`,
    css: `.sb-cta { display: grid; justify-items: center; gap: ${T.s4}; margin: ${T.s6}; padding: ${T.s7} ${
        T.s6}; border-radius: ${T.radiusLg}; background: ${T.surface}; color: ${T.text}; text-align: center; }
.sb-cta h2 { margin: 0; font-size: ${T.title}; }
.sb-cta p { margin: 0; color: ${T.muted}; }
${BUTTON}`
  },
  {
    id: "footer",
    name: "바닥글",
    html:
        `<footer class="sb-footer"><p>© 브랜드</p><nav class="sb-nav"><a href="#">이용약관</a><a href="#">개인정보 처리방침</a><a href="#">문의</a></nav></footer>`,
    css: `.sb-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: ${
        T.s4}; padding: ${T.s6}; border-top: 1px solid ${T.border}; background: ${T.bg}; color: ${
        T.muted}; font-size: ${T.small}; }
.sb-footer p { margin: 0; }
.sb-nav { display: flex; gap: ${T.s5}; margin-inline-start: auto; }
.sb-nav a { color: ${T.muted}; text-decoration: none; }`
  }
];

/** @param {string} id @returns {object|undefined} */
export const blockById = id => BLOCKS.find(block => block.id === id);

/**
 * 블록 CSS를 문서 <style> 하나에 더한다. 이미 있는 규칙은 다시 넣지 않는다.
 * @param {string} styleText @param {object} block @returns {{text: string, added: boolean}}
 */
export const mergeBlockCss = (styleText, block) => mergeCss(styleText, block.css, `섹션 블록: ${block.name}`);

/**
 * 문서 HTML 끝(</body> 앞)에 블록을 넣고 CSS를 마지막 <style>에 더한다(없으면 </head> 앞에 새로). CLI blocks add가 쓴다.
 * 토큰·컴포넌트 블록 <style>은 건드리지 않는다. @param {string} html @param {object} block @returns {string}
 */
export function insertBlock(html, block) {
  const own = [...html.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi)].filter(
      ([, attrs]) => !/\bdata-webd-(?:tokens|components)\b/.test(attrs));
  let out = html;
  const close = /<\/body\s*>/i.exec(out);
  out = close ? out.slice(0, close.index) + block.html + "\n" + out.slice(close.index) : out + "\n" + block.html + "\n";
  if (own.length) {
    const last = own.at(-1), start = last.index + last[0].indexOf(">") + 1;
    const merged = mergeBlockCss(last[2], block).text;
    return out.slice(0, start) + merged + out.slice(start + last[2].length);
  }
  const style = `<style>\n${block.css}\n</style>\n`;
  const head = /<\/head\s*>/i.exec(out);
  return head ? out.slice(0, head.index) + style + out.slice(head.index) : style + out;
}
