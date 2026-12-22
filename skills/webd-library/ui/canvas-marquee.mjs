// 캔버스 왼쪽 끌기(마키 선택·요소 이동·크기 조절). 입력은 미리보기 iframe 또는 바깥 무대에서 시작한다. 한 포인터만 세션을 소유한다.
// 무엇을 할지는 mode(event)가 누를 때 정한다:
//   { className, active(), update(rect, combine, drag), commit(), cancel() } 또는 null(끌기를 받지 않음)
//   outline: false면 사각형을 그리지 않는다. cursor는 끄는 동안의 커서(기본 crosshair).
// drag는 누른 곳에서 움직인 거리와 지금 누른 키 { dx, dy, shift, ctrl }.
// rect는 캔버스(미리보기 문서) 좌표 { left, top, right, bottom }.
// combine: 그냥 끌기 "replace", Shift "add"(더하기), Ctrl·Cmd "toggle"(있으면 빼고 없으면 더하기).

/** 끌기 전 선택(original)과 사각형 안 항목(hits)을 합친다. 순서는 original 다음 새 항목. */
export function combineSelection(original, hits, combine) {
  const before = [...original], inside = [...hits];
  if (combine === "add") return [...before, ...inside.filter(item => !before.includes(item))];
  if (combine === "toggle")
    return [...before.filter(item => !inside.includes(item)), ...inside.filter(item => !before.includes(item))];
  return inside;
}

export function combineMode(event) {
  return event.ctrlKey || event.metaKey ? "toggle" : event.shiftKey ? "add" : "replace";
}

const heldKeys = event => ({shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey});

export function createCanvasMarquee({stage, canvas, frame, scale, moveView, mode}) {
  const rect = document.createElement("div"), shield = document.createElement("div");
  shield.className = "canvas-drag-shield";
  let session, tick;
  function point(event) {
    if (event.view !== frame.contentWindow) return {x: event.clientX, y: event.clientY};
    const bounds = frame.getBoundingClientRect();
    return {x: bounds.left + event.clientX * scale(), y: bounds.top + event.clientY * scale()};
  }
  function canvasPoint(p) {
    const bounds = canvas.getBoundingClientRect();
    return {x: (p.x - bounds.left) / scale(), y: (p.y - bounds.top) / scale()};
  }
  function inside(p, bounds) {
    if (p.x < bounds.left || p.y < bounds.top || p.x >= bounds.right || p.y >= bounds.bottom) return false;
    // 떠 있는 도킹 패널이 캔버스를 덮은 부분도 외부다.
    const hit = document.elementsFromPoint(p.x, p.y).find(el => el !== shield);
    return hit && stage.contains(hit);
  }
  function paint() {
    const {start, end} = session;
    const left = Math.min(start.x, end.x), right = Math.max(start.x, end.x);
    const top = Math.min(start.y, end.y), bottom = Math.max(start.y, end.y);
    const origin = canvas.getBoundingClientRect(), view = stage.getBoundingClientRect(), z = scale();
    Object.assign(rect.style, {
      left: (origin.left - view.left + left * z) + "px",
      top: (origin.top - view.top + top * z) + "px",
      width: (right - left) * z + "px",
      height: (bottom - top) * z + "px"
    });
    session.target.update(
        {left, top, right, bottom}, session.combine, {dx: end.x - start.x, dy: end.y - start.y, ...session.held});
  }
  function edgeSpeed(pos, min, max) {
    const band = Math.min(32, (max - min) / 4);
    if (pos < min + band) return (min + band - pos) / band;
    if (pos > max - band) return (max - band - pos) / band;
    return 0;
  }
  function update(elapsed = 0) {
    const p = session.pointer, bounds = stage.getBoundingClientRect();
    if (inside(p, bounds)) {
      const dx = edgeSpeed(p.x, bounds.left, bounds.right), dy = edgeSpeed(p.y, bounds.top, bounds.bottom);
      if (elapsed && (dx || dy)) moveView(dx * elapsed * 0.65, dy * elapsed * 0.65);
      session.end = canvasPoint(p);
    }
    paint();
  }
  function animate(time) {
    if (!session.target.active() || !stage.getClientRects().length) {
      finish(true);
      return;
    }
    update(Math.min(32, time - session.time));
    session.time = time;
    tick = requestAnimationFrame(animate);
  }
  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function move(event) {
    if (event.pointerId !== session.id) return;
    if (!(event.buttons & 1)) {
      finish(false);
      return;
    }
    const p = point(event);
    if (!session.dragging) {
      if (Math.hypot(p.x - session.down.x, p.y - session.down.y) < 4) return;
      session.dragging = true;
      if (session.target.outline !== false) {
        rect.className = session.target.className + " ui-marquee";
        stage.append(rect);
      }
      shield.style.cursor = session.target.cursor || "";
      document.body.append(shield);
      session.time = performance.now();
      tick = requestAnimationFrame(animate);
    }
    // iframe에서 상위 문서로 넘어갈 때 브라우저가 캡처를 풀기도 한다.
    // 두 창의 리스너와 입력막은 계속 유지하고 다음 이동에서 다시 잡는다.
    if (!shield.hasPointerCapture(session.id)) {
      try {
        shield.setPointerCapture(session.id);
      } catch { /* 입력막에서 계속 수신 */
      }
    }
    consume(event);
    session.pointer = p;
    session.held = heldKeys(event);
    update();
  }
  function wheel(event) {
    if (!session.dragging) return;
    consume(event);
    const p = point(event), bounds = stage.getBoundingClientRect();
    session.pointer = p;
    if (!inside(p, bounds)) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1;
    moveView(-event.deltaX * unit, -event.deltaY * unit);
    update();
  }
  function finish(cancel) {
    if (!session) return;
    const {id, events, target, dragging, surfaces} = session;
    session = null;
    events.abort();
    cancelAnimationFrame(tick);
    if (shield.hasPointerCapture(id)) shield.releasePointerCapture(id);
    rect.remove();
    shield.remove();
    if (!dragging) return;
    if (cancel)
      target.cancel();
    else
      target.commit();
    // 브라우저가 pointerup 뒤에 만드는 클릭만 막고 다음 실제 누름은 정상 처리한다.
    const clickGuard = new AbortController();
    const options = {capture: true, signal: clickGuard.signal};
    for (const surface of surfaces) {
      surface.addEventListener("click", event => {
        if (!event.detail) return;
        consume(event);
        clickGuard.abort();
      }, options);
      surface.addEventListener("pointerdown", () => clickGuard.abort(), options);
    }
  }
  function start(event) {
    // 상태 미리보기(preview-input.mjs)가 만드는 합성 입력은 컴포넌트 몫이다. 사람이 누른 입력만 받는다.
    if (!event.isTrusted || !event.isPrimary || event.pointerType === "touch" || event.button !== 0 || session) return;
    const target = mode(event);
    if (!target) return;
    const p = point(event);
    if (!inside(p, stage.getBoundingClientRect())) return;
    event.preventDefault();  // 링크·이미지의 네이티브 끌기가 포인터를 가져가지 않게 한다.
    // 기본 포커스 이동을 막았으므로 첫 드래그의 Esc도 셸 대신 편집기에서 받는다.
    if (!document.hasFocus()) window.focus();
    const events = new AbortController(), options = {capture: true, signal: events.signal};
    const surfaces = [window, frame.contentWindow];
    const anchor = canvasPoint(p);
    session = {
      id: event.pointerId,
      target,
      combine: combineMode(event),
      held: heldKeys(event),
      start: anchor,
      end: anchor,
      down: p,
      pointer: p,
      dragging: false,
      events,
      surfaces
    };
    for (const surface of surfaces) {
      surface.addEventListener("pointermove", move, options);
      surface.addEventListener("pointerup", e => {
        if (e.pointerId !== session.id) return;
        if (session.dragging) {
          consume(e);
          session.pointer = point(e);
          update();
        }
        finish(false);
      }, options);
      surface.addEventListener("pointercancel", e => {
        if (e.pointerId === session.id) finish(true);
      }, options);
      surface.addEventListener("wheel", wheel, {...options, passive: false});
      surface.addEventListener("keydown", e => {
        if (e.key === "Escape") {
          consume(e);
          finish(true);
        } else
          session.held = heldKeys(e);
      }, options);
      surface.addEventListener("keyup", e => { session.held = heldKeys(e); }, options);
      surface.addEventListener("blur", () => finish(true), {signal: events.signal});
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) finish(true);
    }, options);
    window.addEventListener("pagehide", () => finish(true), options);
  }
  return {start, cancel: () => finish(true), dragging: () => Boolean(session?.dragging)};
}
