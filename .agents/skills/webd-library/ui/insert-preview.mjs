// insert-preview.mjs — 삽입 패널 카드의 미리보기. 블록·컴포넌트 HTML과 CSS(라이브러리 토큰 포함)를 스크립트 없는
// iframe(srcdoc, sandbox)에 그리고 카드 폭에 맞게 줄인다. 같은 내용이면 iframe을 다시 만들지 않는다.

/**
 * 미리보기 문서. 블록은 페이지 폭(1200px) 그대로, 컴포넌트는 가운데에 놓는다.
 * @param {{html: string, css?: string, tokens?: string, kind: "block"|"component"}} part
 * @returns {string}
 */
export function previewDoc({html, css = "", tokens = "", kind}) {
  const frame = kind === "block" ?
      "html,body{margin:0}body{background:var(--color-bg,Canvas);color:var(--color-text,CanvasText)}" :
      "html,body{margin:0;height:100%}body{display:grid;place-items:center;padding:24px;box-sizing:border-box;" +
          "background:var(--color-bg,Canvas);color:var(--color-text,CanvasText)}";
  // 고대비 모드에서도 미리보기는 디자인 그대로의 색
  return `<!doctype html><html><head><meta charset="utf-8"><style>${tokens}\n${css}\n${frame}` +
      `:root{forced-color-adjust:none}</style></head>` +
      `<body>${html}</body></html>`;
}

/** 미리보기 폭(문서 px). 카드 폭 ÷ 이 값이 줄임 비율이다. */
export const PREVIEW_WIDTH = {
  block: 1200,
  component: 360
};

const cache = new Map();
const sizer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(entries => {
  for (const {target} of entries)
    fit(target);
});
function fit(thumb) {
  const width = Number(thumb.dataset.width);
  if (thumb.clientWidth && width) thumb.style.setProperty("--thumb-scale", String(thumb.clientWidth / width));
}

/**
 * 미리보기 칸. key가 같고 srcdoc이 같으면 앞서 만든 칸을 다시 쓴다.
 * @param {string} key @param {string} srcdoc @param {"block"|"component"} kind @returns {HTMLElement}
 */
export function previewThumb(key, srcdoc, kind) {
  const old = cache.get(key);
  if (old?.srcdoc === srcdoc) return old.thumb;
  const thumb = document.createElement("div");
  thumb.className = "ins-thumb";
  thumb.dataset.kind = kind;
  thumb.dataset.width = String(PREVIEW_WIDTH[kind]);
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "");
  frame.setAttribute("loading", "lazy");
  frame.setAttribute("tabindex", "-1");
  frame.setAttribute("aria-hidden", "true");
  frame.srcdoc = srcdoc;
  thumb.append(frame);
  sizer?.observe(thumb);
  cache.set(key, {srcdoc, thumb});
  return thumb;
}
