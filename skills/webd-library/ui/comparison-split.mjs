/** 단독 HTML로 저장하는 비교 프리셋에도 같은 함수를 포함한다. */
export function bindComparisonSplit(viewport, range, handle, label, changed) {
  function update() {
    viewport.style.setProperty("--split", range.value + "%");
    const text = label + " " + range.value + "%";
    range.setAttribute("aria-valuetext", text);
    changed?.(text);
  }
  function drag(event) {
    const box = viewport.getBoundingClientRect();
    const x = event.clientX - box.left - viewport.clientLeft * box.width / viewport.offsetWidth;
    range.value = String(Math.round(100 * x / (viewport.clientWidth * box.width / viewport.offsetWidth)));
    update();
  }
  if (handle) {
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      handle.setPointerCapture(event.pointerId);
      range.focus({preventScroll: true});
      drag(event);
    });
    handle.addEventListener("pointermove", event => {
      if (handle.hasPointerCapture(event.pointerId)) drag(event);
    });
  }
  range.addEventListener("input", update);
  update();
}
