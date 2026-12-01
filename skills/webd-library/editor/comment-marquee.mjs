// 입력은 미리보기 iframe 또는 바깥 무대에서 시작한다. 한 포인터만 세션을 소유한다.
export function createCommentMarquee({ stage, canvas, frame, review, enabled, scale, moveView }) {
  const rect = document.createElement("div"), shield = document.createElement("div");
  rect.className = "comment-marquee";
  shield.className = "comment-drag-shield";
  let session, tick;
  function point(event) {
    if (event.view !== frame.contentWindow) return { x:event.clientX, y:event.clientY };
    const bounds = frame.getBoundingClientRect();
    return { x:bounds.left + event.clientX * scale(), y:bounds.top + event.clientY * scale() };
  }
  function canvasPoint(p) {
    const bounds = canvas.getBoundingClientRect();
    return { x:(p.x - bounds.left) / scale(), y:(p.y - bounds.top) / scale() };
  }
  function inside(p, bounds) {
    if (p.x < bounds.left || p.y < bounds.top || p.x >= bounds.right || p.y >= bounds.bottom) return false;
    // 떠 있는 도킹 패널이 캔버스를 덮은 부분도 외부다.
    const hit = document.elementsFromPoint(p.x, p.y).find(el => el !== shield);
    return hit && stage.contains(hit);
  }
  function paint() {
    const { start, end } = session;
    const left = Math.min(start.x,end.x), right = Math.max(start.x,end.x);
    const top = Math.min(start.y,end.y), bottom = Math.max(start.y,end.y);
    const origin = canvas.getBoundingClientRect(), view = stage.getBoundingClientRect(), z = scale();
    Object.assign(rect.style, { left:(origin.left - view.left + left*z) + "px", top:(origin.top - view.top + top*z) + "px",
      width:(right-left)*z + "px", height:(bottom-top)*z + "px" });
    const hits = new Set();
    for (const marker of canvas.querySelectorAll(".comment-marker")) {
      const x = Number(marker.dataset.x), y = Number(marker.dataset.y);
      if (x >= left && x <= right && y >= top && y <= bottom) hits.add(marker.dataset.thread);
    }
    review.selectComments(hits);
  }
  function edgeSpeed(pos, min, max) {
    const band = Math.min(32, (max-min)/4);
    if (pos < min + band) return (min + band - pos)/band;
    if (pos > max - band) return (max - band - pos)/band;
    return 0;
  }
  function update(elapsed = 0) {
    const p = session.pointer, bounds = stage.getBoundingClientRect();
    if (inside(p, bounds)) {
      const dx = edgeSpeed(p.x, bounds.left, bounds.right), dy = edgeSpeed(p.y, bounds.top, bounds.bottom);
      if (elapsed && (dx || dy)) moveView(dx*elapsed*0.65, dy*elapsed*0.65);
      session.end = canvasPoint(p);
    }
    paint();
  }
  function animate(time) {
    if (!enabled() || !stage.getClientRects().length) { finish(true); return; }
    update(Math.min(32, time - session.time));
    session.time = time;
    tick = requestAnimationFrame(animate);
  }
  function consume(event) { event.preventDefault(); event.stopImmediatePropagation(); }
  function move(event) {
    if (event.pointerId !== session.id) return;
    if (!(event.buttons & 1)) { finish(false); return; }
    const p = point(event);
    if (!session.dragging) {
      if (Math.hypot(p.x-session.down.x,p.y-session.down.y) < 4) return;
      session.dragging = true;
      stage.append(rect);
      document.body.append(shield);
      session.time = performance.now();
      tick = requestAnimationFrame(animate);
    }
    // iframe에서 상위 문서로 넘어갈 때 브라우저가 캡처를 풀기도 한다.
    // 두 창의 리스너와 입력막은 계속 유지하고 다음 이동에서 다시 잡는다.
    if (!shield.hasPointerCapture(session.id)) {
      try { shield.setPointerCapture(session.id); } catch { /* 입력막에서 계속 수신 */ }
    }
    consume(event);
    session.pointer = p;
    update();
  }
  function wheel(event) {
    if (!session.dragging) return;
    consume(event);
    const p = point(event), bounds = stage.getBoundingClientRect();
    session.pointer = p;
    if (!inside(p, bounds)) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1;
    moveView(-event.deltaX*unit, -event.deltaY*unit);
    update();
  }
  function finish(cancel) {
    if (!session) return;
    const { id, events, original, dragging, surfaces } = session;
    session = null;
    events.abort();
    cancelAnimationFrame(tick);
    if (shield.hasPointerCapture(id)) shield.releasePointerCapture(id);
    rect.remove(); shield.remove();
    if (!dragging) return;
    if (cancel) review.selectComments(original);
    // 브라우저가 pointerup 뒤에 만드는 클릭만 막고 다음 실제 누름은 정상 처리한다.
    const clickGuard = new AbortController();
    const options = { capture:true, signal:clickGuard.signal };
    for (const surface of surfaces) {
      surface.addEventListener("click", event => {
        if (!event.detail) return;
        consume(event); clickGuard.abort();
      }, options);
      surface.addEventListener("pointerdown", () => clickGuard.abort(), options);
    }
  }
  function start(event) {
    if (!enabled() || !event.isPrimary || event.pointerType === "touch" || event.button !== 0 || session ||
        !canvas.querySelector(".comment-marker")) return;
    const p = point(event);
    if (!inside(p, stage.getBoundingClientRect())) return;
    event.preventDefault(); // 링크·이미지의 네이티브 끌기가 포인터를 가져가지 않게 한다.
    const events = new AbortController(), options = { capture:true, signal:events.signal };
    const surfaces = [window, frame.contentWindow];
    const anchor = canvasPoint(p);
    session = { id:event.pointerId, original:review.selectedComments(), start:anchor, end:anchor,
      down:p, pointer:p, dragging:false, events, surfaces };
    for (const surface of surfaces) {
      surface.addEventListener("pointermove", move, options);
      surface.addEventListener("pointerup", e => {
        if (e.pointerId !== session.id) return;
        if (session.dragging) { consume(e); session.pointer = point(e); update(); }
        finish(false);
      }, options);
      surface.addEventListener("pointercancel", e => { if (e.pointerId === session.id) finish(true); }, options);
      surface.addEventListener("wheel", wheel, { ...options, passive:false });
      surface.addEventListener("keydown", e => {
        if (e.key === "Escape") { consume(e); finish(true); }
      }, options);
      surface.addEventListener("blur", () => finish(true), {signal:events.signal});
    }
    document.addEventListener("visibilitychange", () => { if (document.hidden) finish(true); }, options);
    window.addEventListener("pagehide", () => finish(true), options);
  }
  return { start, cancel:() => finish(true) };
}
