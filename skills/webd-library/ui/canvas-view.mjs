import {
  ZOOM_STEPS,
  clampZoom,
  fitZoom,
  stepZoom,
  wheelZoom,
  zoomAround,
  zoomControl as createZoomControl
} from "/kit/zoom.mjs";
/** 캔버스 좌표와 확대 도구를 연결한다. @param {object} context @returns {object} 보기 명령 */
export function createCanvasView({$, S, invalidate, extent = () => ({w: 0, h: 0})}) {
  // ---------- 캔버스(무대): 스크롤바 없이 이동·확대 ----------
  // 왼쪽 클릭 = 요소 선택 · 오른쪽(또는 가운데) 끌기 = 이동 · 그냥 오른쪽 클릭 = 메뉴
  // 페이지 위 휠 = 그 페이지 스크롤(브라우저처럼) · 바깥 휠 = 캔버스 위아래 이동(Shift면 좌우)
  // Ctrl+휠·트랙패드 집기 = 확대·축소
  // Space를 누른 채 왼쪽 끌기도 이동. 미리보기 안(iframe)에서 일어난 입력도 같은 함수로 받는다.
  let zoomControl;
  // 반응형 프레임을 나란히 보면 그 폭까지 캔버스로 본다(맞춤·이동 한계)
  const canvasSize = () => {
    const more = extent();
    return {w: $("canvas").offsetWidth + more.w, h: Math.max($("canvas").offsetHeight, more.h)};
  };
  // 수동 이동·확대 전까지는 프로젝트 패널과 문서 탭이 바꾼 크기에 맞춘다.
  let fitLimit = null;
  function applyView() {
    fitLimit = null;
    renderView();
  }
  function renderView() {
    invalidate();
    // 캔버스를 무대 밖으로 완전히 내보내지 않는다: 어느 쪽이든 가장자리 KEEP px은 늘 보이게
    const st0 = $("stage"), {w: cw, h: ch} = canvasSize();
    if (st0.clientWidth && st0.clientHeight && cw && ch) {
      const KEEP = 56, W = cw * S.view.z, H = ch * S.view.z;
      S.view.x = Math.min(st0.clientWidth - KEEP, Math.max(KEEP - W, S.view.x));
      S.view.y = Math.min(st0.clientHeight - KEEP, Math.max(KEEP - H, S.view.y));
    }
    const {x, y, z} = S.view;
    $("canvas").style.setProperty("--canvas-scale", String(z));
    $("canvas").style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${z})`;
    // 점 격자는 화면에서 16px보다 촘촘해지면 두 배씩 넓힌다(작게 볼 때 무늬가 글자를 덮지 않게)
    let g = 24 * z;
    while (g < 16)
      g *= 2;
    const st = $("stage");
    st.style.backgroundSize = `${g}px ${g}px`;
    st.style.backgroundPosition = `${Math.round(x)}px ${Math.round(y)}px`;
    zoomControl?.update(z);
  }
  /** 화면에 맞춤: 캔버스(브라우저 창 크기)가 다 보이게. cap이면 100%보다 크게 키우지 않는다(처음 열 때) */
  function fitView(cap = false) {
    fitLimit = cap ? 1 : ZOOM_STEPS.at(-1);
    resizeView();
  }
  function resizeView() {
    const st = $("stage"), {w, h} = canvasSize();
    if (!S.viewSet || !st.clientWidth || !st.clientHeight || !w || !h) return;
    if (fitLimit !== null) {
      const PAD = 24, TOP = 40;  // 위는 캔버스 이름표 자리
      const z = fitZoom(
          {width: w, height: h}, {width: st.clientWidth, height: Math.max(1, st.clientHeight - TOP)},
          {padding: PAD, max: fitLimit});
      S.view = {z, x: (st.clientWidth - w * z) / 2, y: TOP + (st.clientHeight - TOP - h * z) / 2};
    }
    renderView();
  }
  function zoomTo(z, ax, ay) {
    const st = $("stage");
    if (ax == null) {
      ax = st.clientWidth / 2;
      ay = st.clientHeight / 2;
    }
    const next = zoomAround({x: S.view.x, y: S.view.y, zoom: S.view.z}, clampZoom(z), {x: ax, y: ay});
    S.view = {z: next.zoom, x: next.x, y: next.y};
    applyView();
  }
  const zoomStep = (dir) => zoomTo(stepZoom(S.view.z, dir));
  /** 입력 좌표를 무대(stage) 기준으로. 미리보기 안에서 온 입력이면 캔버스 배율을 적용한다 */
  function stagePoint(e, fromDoc) {
    const sr = $("stage").getBoundingClientRect();
    if (!fromDoc) return {x: e.clientX - sr.left, y: e.clientY - sr.top};
    const fr = $("frame").getBoundingClientRect();
    return {x: fr.left - sr.left + e.clientX * S.view.z, y: fr.top - sr.top + e.clientY * S.view.z};
  }
  function onWheel(e, fromDoc) {
    // 페이지 안 휠은 그 페이지가 스크롤한다
    if (fromDoc && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const p = stagePoint(e, fromDoc);
      zoomTo(wheelZoom(S.view.z, e), p.x, p.y);
      return;
    }
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? $("stage").clientHeight : 1;
    let dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.shiftKey && !dx) [dx, dy] = [dy, 0];
    S.view = {...S.view, x: S.view.x - dx, y: S.view.y - dy};
    applyView();
  }
  // 무대 오른쪽 아래 확대 도구(늘 보임): 축소 · 비율(누르면 100%) · 확대 · 화면에 맞춤
  (function stageTools() {
    const box = document.createElement("div");
    box.className = "stage-tools";
    box.setAttribute("role", "toolbar");
    box.setAttribute("aria-label", "캔버스 보기");
    zoomControl = createZoomControl({
      label: "캔버스 배율",
      change: value => value === "fit" ? fitView(false) : zoomTo(value),
      fit: {tip: "화면에 맞춤\nF · Home · Shift+1", toggle: false}
    });
    zoomControl.input.id = "zoom";
    zoomControl.fitButton.classList.add("st-btn");
    zoomControl.fitButton.addEventListener("click", event => event.stopPropagation());
    box.append(zoomControl.group);
    for (const ev of ["pointerdown", "wheel", "contextmenu"])
      box.addEventListener(ev, (e) => e.stopPropagation());
    $("stage").append(box);
  })();
  new ResizeObserver(resizeView).observe($("stage"));
  return {canvasSize, applyView, fitView, refreshView: resizeView, zoomTo, zoomStep, stagePoint, onWheel};
}
