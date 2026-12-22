// 스크롤은 브라우저에 맡기고 현재 조작하는 영역 위에 손잡이 하나만 그린다.
export function initOverlayScrollbar() {
  const root = document.documentElement;
  const thumb = document.createElement("div");
  thumb.className = "ui-scroll-thumb";
  thumb.setAttribute("aria-hidden", "true");
  thumb.hidden = true;
  document.body.append(thumb);
  root.classList.add("ui-overlay-scroll");

  let owner = null, drag = null, frame = 0, timer = 0, travel = 0;
  const resize = new ResizeObserver(schedule);
  const content = new MutationObserver(schedule);
  function hide() {
    if (drag) return;
    clearTimeout(timer);
    resize.disconnect();
    content.disconnect();
    owner = null;
    thumb.hidden = true;
  }
  function schedule() {
    if (!frame && owner) frame = requestAnimationFrame(draw);
  }
  function draw() {
    frame = 0;
    if (!owner || !owner.isConnected || owner.scrollHeight <= owner.clientHeight) return hide();
    const page = owner === document.scrollingElement;
    const box = owner.getBoundingClientRect();
    const top = page ? 0 : box.top + owner.clientTop;
    const right = page ? root.clientWidth : box.left + owner.clientLeft + owner.clientWidth;
    const height = owner.clientHeight;
    const track = Math.max(0, height - 4);
    const size = Math.min(track, Math.max(24, track * height / owner.scrollHeight));
    travel = track - size;
    const y = top + 2 + travel * owner.scrollTop / (owner.scrollHeight - height);
    thumb.style.left = (right - 10) + "px";
    thumb.style.top = y + "px";
    thumb.style.height = size + "px";
    thumb.hidden = false;
  }
  function reveal(el) {
    if (!el || el === thumb || drag) return;
    if (owner !== el) {
      resize.disconnect();
      content.disconnect();
      owner = el;
      resize.observe(el);
      content.observe(el, {childList: true, subtree: true});
      const host = el.closest("[role=\"menu\"], dialog[open]") || document.body;
      if (thumb.parentElement !== host) host.append(thumb);
    }
    clearTimeout(timer);
    timer = setTimeout(hide, 600);
    schedule();
  }
  document.addEventListener("scroll", e => {
    const el = e.target === document ? document.scrollingElement : e.target;
    if (el instanceof Element && el.scrollHeight > el.clientHeight) reveal(el);
    if (owner) schedule();
  }, true);
  window.addEventListener("resize", schedule);
  thumb.addEventListener("pointerdown", e => {
    if (!owner || !travel || e.button !== 0) return;
    e.preventDefault();
    clearTimeout(timer);
    drag = {y: e.clientY, top: owner.scrollTop, scale: (owner.scrollHeight - owner.clientHeight) / travel};
    thumb.setPointerCapture(e.pointerId);
  });
  thumb.addEventListener("pointermove", e => {
    if (drag) owner.scrollTop = drag.top + (e.clientY - drag.y) * drag.scale;
  });
  thumb.addEventListener("lostpointercapture", () => {
    drag = null;
    reveal(owner);
  });
  thumb.addEventListener("wheel", e => {
    if (!owner || e.ctrlKey || !e.deltaY) return;
    e.preventDefault();
    owner.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? owner.clientHeight : 1);
  }, {passive: false});
}
