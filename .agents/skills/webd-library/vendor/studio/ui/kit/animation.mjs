import {studioElement as el, studioIconButton} from "./studio-ui.mjs";

import {icon} from "./icons.mjs";
import {pointerDrag} from "./pointer-drag.mjs";

export function playButton(playing, toggle, shortcut = "") {
  const button = studioIconButton(icon("play"), "재생", toggle);
  button.classList.add("ui-play");
  function sync(on) {
    const name = on ? "일시 정지" : "재생";
    button.replaceChildren(icon(on ? "pause" : "play"));
    button.setAttribute("aria-label", name);
    button.dataset.tip = name + (shortcut ? "\n" + shortcut : "");
  }
  sync(playing);
  return {button, sync};
}

export function animationGrid(slider, tracks = el("div"), ...extra) {
  const labels = el("div", {class: "ruler-labels", "aria-hidden": "true"});
  const grid =
      el("div", {class: "ui-animation"},
         el("div", {class: "timeline-row ruler-row"}, el("span", {text: "시간 (초)"}),
            el("div", {class: "ruler"}, labels, slider)),
         tracks, ...extra, el("span", {class: "time-cursor", "aria-hidden": "true"}));
  return {grid, labels, tracks};
}

export function animationRuler(labels, duration) {
  labels.replaceChildren(
      ...Array.from({length: 7}, (_, i) => el("span", {text: String(Number((duration * i / 6).toFixed(2)))})));
}

export function playhead(grid, phase) {
  grid.style.setProperty("--phase", String(Math.min(1, Math.max(0, phase || 0))));
}

// 마지막 시각은 다음 루프의 시작일 수 있다. 각 구간의 첫 프레임만 하나씩 표시한다.
export function animationFilmstrip({seek, paint, signal}) {
  const strip = el("div", {class: "ui-filmstrip", role: "group", "aria-label": "프레임 미리보기"});
  let cells = [], active, raf, timer, dirty = false;
  function cancel() {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
  }
  function refresh(delay = 120) {
    cancel();
    dirty = true;
    if (!cells.length || signal.aborted || !strip.offsetWidth) return;
    let index = 0;
    function draw() {
      if (signal.aborted || !strip.offsetWidth) return;
      const {canvas, frame, button, tip} = cells[index++];
      try {
        paint(canvas, frame);
        button.dataset.tip = tip;
        button.dataset.ready = "true";
      } catch {
        canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
        button.dataset.ready = "false";
        button.dataset.tip = frame + "프레임으로 이동 · 미리보기 없음";
      }
      if (index < cells.length)
        raf = requestAnimationFrame(draw);
      else
        dirty = false;
    }
    timer = setTimeout(() => { raf = requestAnimationFrame(draw); }, delay);
  }
  const observer = new ResizeObserver(() => {
    if (dirty && strip.offsetWidth) refresh(0);
  });
  observer.observe(strip);
  signal.addEventListener("abort", () => {
    cancel();
    observer.disconnect();
  }, {once: true});
  function reset(total) {
    const count = Math.min(8, total);
    active = null;
    cells = Array.from({length: count}, (_, i) => {
      const frame = Math.floor(i * total / count);
      const end = Math.floor((i + 1) * total / count) - 1;
      const tip = (frame === end ? frame : frame + "–" + end) + "프레임 · " + frame + "프레임으로 이동";
      const canvas = el("canvas", {width: 160, height: 160, "aria-hidden": "true"});
      const button =
          el("button",
             {type: "button", "data-frame": frame, "aria-label": frame + "프레임으로 이동", onclick: () => seek(frame)},
             canvas, el("span", {text: String(frame).padStart(2, "0")}));
      return {frame, canvas, button, tip};
    });
    strip.replaceChildren(...cells.map(c => c.button));
    strip.scrollLeft = 0;
    refresh(0);
  }
  function sync(frame) {
    const current = cells.findLast(c => c.frame <= frame);
    if (current === active) return;
    active?.button.removeAttribute("aria-current");
    active = current;
    active?.button.setAttribute("aria-current", "true");
    if (active && strip.scrollWidth > strip.clientWidth) {
      const box = strip.getBoundingClientRect(), rect = active.button.getBoundingClientRect();
      if (rect.left < box.left)
        strip.scrollLeft += rect.left - box.left;
      else if (rect.right > box.right)
        strip.scrollLeft += rect.right - box.right;
    }
  }
  return {strip, reset, refresh, sync};
}

// 0은 가운데 선, ±1은 위아래 끝. 시간과 값의 단위는 편집기가 변환한다.
export function animationTrack(name, values, color, seek) {
  const label = el("span", {title: name}, el("span", {class: "track-name", text: name}));
  const plot = el("div", {class: "track-plot", title: name + " · 드래그하여 재생 위치 이동"});
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 20");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "polyline");
  path.setAttribute(
      "points", values.map((v, i) => (100 * i / (values.length - 1)) + "," + (10 - 10 * v).toFixed(2)).join(" "));
  svg.append(path);
  plot.append(svg);
  function scrub(e) {
    const rect = plot.getBoundingClientRect();
    seek(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
  }
  pointerDrag(plot, {
    start(e) {
      scrub(e);
      return true;
    },
    move: scrub
  });
  plot.onclick = e => {
    if (!e.detail) scrub(e);
  };
  const row = el("div", {class: "timeline-row channel-track"}, label, plot);
  row.style.setProperty("--track-color", color);
  return {row, label, plot};
}
