// responsive-frames.mjs — 반응형 프레임. 편집하는 미리보기 옆에 다른 브레이크포인트 폭의 프레임을 나란히 둔다.
// 폭은 라이브러리 토큰 breakpoint.*(px)에서 읽고, 없으면 375·768·1440. 프레임은 지금 편집 중인 HTML(저장 전 포함)과
// 라이브러리 토큰·컴포넌트 CSS로 그리며, 캔버스와 함께 확대·이동한다. 프레임은 주 캔버스처럼 저장 높이의 브라우저 창이고,
// 주 캔버스를 스크롤하면 같은 비율로 따라 스크롤한다. 프레임을 누르면 그 폭으로 편집한다.

export const DEFAULT_BREAKPOINTS = [375, 768, 1440];

/**
 * 토큰 목록에서 브레이크포인트 폭(px, 작은 것부터). 없으면 기본값.
 * @param {{path: string, css: string|null}[]|undefined} list @returns {{name: string, width: number}[]}
 */
export function breakpoints(list) {
  const found = (list ?? [])
                    .filter(token => token.path.startsWith("breakpoint.") && /^\d+(\.\d+)?px$/.test(token.css ?? ""))
                    .map(token => ({name: token.path.slice("breakpoint.".length), width: parseFloat(token.css)}))
                    .sort((a, b) => a.width - b.width);
  return found.length ? found : DEFAULT_BREAKPOINTS.map(width => ({name: `${width}`, width}));
}

/**
 * 프레임에 넣을 문서: 상대 경로가 원래 문서 폴더를 가리키도록 <base>를 넣고, 토큰·컴포넌트 CSS를 레이어로 붙인다.
 * @param {string} html @param {{base: string, tokens?: string, components?: string}} parts
 */
export function frameDocument(html, {base, tokens = "", components = "", script = ""}) {
  const extra = `<base href="${base}"><style>${tokens}</style><style>${components}</style>${script}`;
  const head = /<head(?:\s[^>]*)?>/i.exec(html);
  return head ? html.slice(0, head.index + head[0].length) + extra + html.slice(head.index + head[0].length) :
                extra + html;
}

// 주 캔버스 스크롤 비율(0~1)을 받아 같은 비율로 스크롤한다. 폭마다 페이지 길이가 달라 위치 대신 비율을 쓴다.
const FOLLOW =
    "<script>(() => { let ratio = 0; const go = () => { const max = document.documentElement.scrollHeight - " +
    "innerHeight; scrollTo(0, Math.max(0, max) * ratio); }; addEventListener(\"message\", event => { " +
    "if (event.source !== parent || !Number.isFinite(event.data?.webdPeerScroll)) return; " +
    "ratio = event.data.webdPeerScroll; go(); }); addEventListener(\"load\", go); })();</script>";

/**
 * @param {{$: Function, S: object, ID: string, sourceWithEdits: () => string, onResize: () => void,
 *   baseHeight: () => number, pick: (width: number) => void}} view
 *   onResize: 켜고 끌 때 캔버스 맞춤을 다시 한다
 *   baseHeight: 프레임(브라우저 창) 높이 · pick: 프레임을 누르면 그 폭으로 편집한다
 * @returns {{on: () => boolean, toggle: (value?: boolean) => void, update: () => void, widths: () => object[],
 *   extent: () => {w: number, h: number}, follow: (ratio: number) => void}} follow: 주 캔버스 스크롤 비율을 따른다
 */
export function createResponsiveFrames({$, S, ID, sourceWithEdits, onResize, baseHeight, pick}) {
  const GAP = 48;
  const root = document.createElement("div");
  root.className = "peers";
  root.hidden = true;
  $("canvas").append(root);
  let active = false, timer = null, drawn = "", ratio = 0;
  const tell = frame => frame.contentWindow?.postMessage({webdPeerScroll: ratio}, "*");
  /** 주 캔버스 스크롤 비율(0~1)을 나란히 보기 프레임에 전한다 */
  function follow(next) {
    ratio = Math.min(1, Math.max(0, Number(next) || 0));
    if (active)
      for (const frame of root.querySelectorAll(".peer-frame"))
        tell(frame);
  }

  const widths = () => breakpoints(S.tokens?.list);
  function render() {
    timer = null;
    if (!active) return;
    let html;
    try {
      html = sourceWithEdits();
    } catch {
      return;
    }
    const main = Number($("vp").value);
    const others = widths().filter(({width}) => width !== main);
    const parts = {
      base: `/lib/${encodeURIComponent(ID)}/`,
      tokens: S.tokens?.css ?? "",
      components: S.componentCss ?? ""
    };
    const key = JSON.stringify([others, html, parts]);
    if (key === drawn) return;
    drawn = key;
    const doc = frameDocument(html, {...parts, script: FOLLOW});
    // 같은 폭 프레임은 다시 만들지 않고 문서만 바꾼다
    const old = new Map([...root.children].map(box => [box.dataset.width, box]));
    root.style.left = `calc(100% + ${GAP}px)`;
    root.style.gap = `${GAP}px`;
    root.replaceChildren(...others.map(({name, width}) => {
      const box = old.get(String(width)) ?? peer(name, width);
      const frame = box.querySelector(".peer-frame");
      frame.style.height = `${baseHeight()}px`;
      frame.srcdoc = doc;
      return box;
    }));
  }
  function peer(name, width) {
    const box = document.createElement("figure");
    box.className = "peer";
    box.dataset.width = String(width);
    const caption = document.createElement("button");
    caption.type = "button";
    caption.className = "canvas-label peer-label";
    // 좁은 프레임에서도 잘리지 않게 폭만 쓰고, 이름은 툴팁에 둔다
    caption.textContent = String(width);
    caption.dataset.tip = `${name === String(width) ? "" : name + " · "}${width}px로 편집`;
    const frame = document.createElement("iframe");
    frame.className = "peer-frame";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("tabindex", "-1");
    frame.setAttribute("aria-hidden", "true");
    frame.title = `${width}px 미리보기`;
    frame.name = `peer-${width}`;
    frame.style.width = `${width}px`;
    frame.style.height = `${baseHeight()}px`;
    // 문서를 새로 읽으면 지금 스크롤 비율로 맞춘다
    frame.addEventListener("load", () => tell(frame));
    // 프레임 위 투명 버튼: 누르면 이 폭이 편집 대상이 된다(Webflow 캔버스 펼치기처럼)
    const cover = document.createElement("button");
    cover.type = "button";
    cover.className = "peer-pick";
    cover.setAttribute("aria-label", `${width}px로 편집`);
    cover.dataset.tip = `${width}px로 편집`;
    for (const button of [caption, cover]) {
      button.addEventListener("pointerdown", event => event.stopPropagation());
      button.addEventListener("click", event => {
        event.stopPropagation();
        pick(width);
      });
    }
    box.append(caption, frame, cover);
    return box;
  }
  const update = () => {
    if (!active || timer) return;
    timer = setTimeout(render, 200);
  };
  function toggle(value = !active) {
    active = value;
    root.hidden = !active;
    drawn = "";
    if (active)
      render();
    else
      root.replaceChildren();
    onResize(true);
  }
  /** 캔버스 크기 계산에 더할 폭·높이 */
  const extent = () =>
      (active && !root.hidden && root.childElementCount ? {w: root.offsetWidth + GAP, h: root.offsetHeight} :
                                                          {w: 0, h: 0});
  document.addEventListener("webd-styles-changed", update);
  return {on: () => active, toggle, update, widths, extent, follow};
}
