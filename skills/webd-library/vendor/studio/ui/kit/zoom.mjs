// 확대·축소: 배율 계산(단계·맞춤·기준점 확대·휠)과 배율 조절 컨트롤(− 백분율 + · 맞춤).
// 배율은 1 = 100%인 수로 다룬다. 화면에 그리는 일(transform·캔버스 크기)은 도구가 한다.
import {icon} from "./icons.mjs";
import {studioIconButton} from "./studio-ui.mjs";
import {stepper} from "./studio-controls.mjs";

export const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16];

/** 배율을 [min, max] 안으로 */
export const clampZoom = (zoom, min = ZOOM_STEPS[0], max = ZOOM_STEPS.at(-1)) => Math.max(min, Math.min(max, zoom));

/**
 * 다음 단계 배율. 단계 사이에 있으면 가장 가까운 다음(이전) 단계로 간다.
 * @param {number} zoom
 * @param {-1|1} direction
 * @param {{steps?: number[], min?: number, max?: number}} [options]
 */
export function stepZoom(zoom, direction, {steps = ZOOM_STEPS, min = steps[0], max = steps.at(-1)} = {}) {
  const next = direction > 0 ? steps.find(s => s > zoom + 1e-3) ?? max : steps.findLast(s => s < zoom - 1e-3) ?? min;
  return clampZoom(next, min, max);
}

/**
 * 내용(content)이 칸(box)에 다 들어가는 배율.
 * @param {{width: number, height: number}} content
 * @param {{width: number, height: number}} box
 * @param {{padding?: number, min?: number, max?: number}} [options] padding: 칸 가장자리에 남길 여백(px, 한쪽)
 */
export function fitZoom(content, box, {padding = 0, min = ZOOM_STEPS[0], max = ZOOM_STEPS.at(-1)} = {}) {
  if (!content.width || !content.height) return clampZoom(1, min, max);
  const zoom = Math.min((box.width - padding * 2) / content.width, (box.height - padding * 2) / content.height);
  return clampZoom(zoom, min, max);
}

/**
 * 기준점(point, 칸 좌표)이 그 자리에 머물게 배율을 바꾼 보기. 보기는 {x, y, zoom}(내용의 왼쪽 위 위치와 배율).
 * @param {{x: number, y: number, zoom: number}} view
 * @param {number} zoom
 * @param {{x: number, y: number}} point
 */
export function zoomAround(view, zoom, point) {
  const k = zoom / view.zoom;
  return {zoom, x: point.x - (point.x - view.x) * k, y: point.y - (point.y - view.y) * k};
}

/** 휠 한 번에 바뀐 배율(위로 굴리면 확대). 줄 단위(deltaMode 1) 휠도 비슷한 속도로 맞춘다. */
export const wheelZoom = (zoom, event) => zoom * Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0015));

/**
 * 배율 조절 컨트롤(.ui-stepper + 맞춤 버튼). 백분율을 쳐 넣거나 −/+로 단계를 옮긴다.
 * fit을 주면 맞춤 버튼이 생기고 change("fit")을 부른다. 맞춤이 계속 유지되는 상태면 버튼이 눌린 모양이 되고,
 * 한 번만 맞추는 동작이면 fit.toggle을 false로 준다.
 * 도구는 배율이 바뀔 때마다 update(배율, {fit})로 표시를 맞춘다.
 * @param {{label: string, change: (zoom: number|"fit") => void, value?: number, min?: number, max?: number,
 *   steps?: number[], fit?: {label?: string, tip?: string, toggle?: boolean}|null, key?: string}} options
 * @returns {{group: HTMLElement, input: HTMLInputElement, fitButton: HTMLButtonElement|null,
 *   update: (zoom: number, state?: {fit?: boolean}) => void}}
 */
export function zoomControl({
  label,
  change,
  value = 1,
  min = ZOOM_STEPS[0],
  max = ZOOM_STEPS.at(-1),
  steps = ZOOM_STEPS,
  fit = null,
  key = "zoom"
}) {
  let current = value;
  const control = stepper({
    label,
    value: Math.round(value * 100),
    min: Math.round(min * 100),
    max: Math.round(max * 100),
    unit: "%",
    key,
    commit: percent => change(clampZoom(percent / 100, min, max)),
    step: direction => change(stepZoom(current, direction, {steps, min, max})),
    decrease: "축소",
    increase: "확대"
  });
  let group = control.group, fitButton = null;
  const toggle = fit?.toggle !== false;
  if (fit) {
    fitButton = studioIconButton(
        icon("target-root"), fit.label ?? "화면에 맞춤", () => change("fit"),
        {class: `ui-icon-quiet ui-icon-compact${toggle ? " ui-icon-toggle" : ""}`, "data-tip": fit.tip ?? null});
    if (toggle) fitButton.setAttribute("aria-pressed", "false");
    group = document.createElement("span");
    group.className = "ui-zoom";
    group.append(control.group, fitButton);
  }
  function update(zoom, {fit: fitted = false} = {}) {
    current = zoom;
    control.update(Math.round(zoom * 100));
    if (toggle) fitButton?.setAttribute("aria-pressed", String(fitted));
  }
  update(value);
  return {group, input: control.input, fitButton, update};
}

/**
 * 배율을 바꿔 보는 칸: 배율 조절 컨트롤 + 맞춤 상태 기억 + Ctrl(⌘)+휠 확대.
 * 맞춤 상태면 칸 크기가 바뀔 때마다 다시 맞춘다. 휠은 커서 아래 점이 그대로 있게 확대한다(기본은 칸의 스크롤을 옮김).
 * 그림을 그리는 일(캔버스 크기·변환)은 apply(배율)가 한다.
 * @param {object} options zoomControl의 label·min·max·steps·key도 받는다. fit은 맞춤 버튼 설정(null이면 버튼 없음).
 * @param {HTMLElement} options.viewport 내용을 담는 칸(크기를 재는 기준)
 * @param {(zoom: number) => void} options.apply 배율이 정해질 때마다 부른다
 * @param {() => {width: number, height: number}} [options.size] 내용 크기(px). 맞춤 계산에 쓴다
 * @param {(box: {width: number, height: number}) => number} [options.fitTo] 맞춤 배율을 직접 계산(size 대신)
 * @param {number} [options.padding] 맞춤 때 칸 가장자리에 남길 여백(px, 한쪽)
 * @param {number} [options.fitMax] 맞춤 배율의 상한(예: 1이면 작은 그림을 키우지 않음)
 * @param {number|"fit"} [options.start] 처음 배율
 * @param {boolean|HTMLElement[]} [options.wheel] Ctrl+휠을 받을 요소(true면 viewport, false면 받지 않음)
 * @param {(ratio: number, point: {x: number, y: number}) => void} [options.anchor] 휠 확대 뒤 point(받은 요소 기준 px)가
 *   그대로 보이게 화면을 옮긴다. 없으면 viewport 스크롤을 옮긴다
 * @param {() => void} [options.recenter] 버튼·입력으로 배율을 바꿀 때(휠이 아닐 때) 먼저 부른다(예: 이동 초기화)
 * @returns {{group: HTMLElement, zoom: () => number, fitted: () => boolean,
 *   set: (value: number|"fit") => void, refresh: () => void, dispose: () => void}}
 */
export function zoomView({
  viewport,
  apply,
  size = null,
  fitTo = null,
  padding = 0,
  fitMax,
  start = "fit",
  wheel = true,
  anchor = null,
  recenter = null,
  fit = {},
  ...control
}) {
  const {min = ZOOM_STEPS[0], max = ZOOM_STEPS.at(-1)} = control;
  let mode = start, zoom = start === "fit" ? 1 : clampZoom(start, min, max);
  const zoomer = zoomControl({...control, value: zoom, fit, change: value => set(value)});
  function measure() {
    const box = {width: viewport.clientWidth, height: viewport.clientHeight};
    if (fitTo) return clampZoom(fitTo(box), min, fitMax ?? max);
    return fitZoom(size(), box, {padding, min, max: fitMax ?? max});
  }
  function refresh() {
    zoom = mode === "fit" ? measure() : mode;
    apply(zoom);
    zoomer.update(zoom, {fit: mode === "fit"});
  }
  function scrollTo(ratio, point) {
    viewport.scrollLeft = (viewport.scrollLeft + point.x) * ratio - point.x;
    viewport.scrollTop = (viewport.scrollTop + point.y) * ratio - point.y;
  }
  function set(value, point = null) {
    const before = zoom;
    if (!point) recenter?.();
    mode = value === "fit" ? "fit" : clampZoom(value, min, max);
    refresh();
    if (point && zoom !== before) (anchor ?? scrollTo)(zoom / before, point);
  }
  const observer = new ResizeObserver(() => {
    if (mode === "fit") refresh();
  });
  observer.observe(viewport);
  const targets = wheel === true ? [viewport] : wheel || [];
  function onWheel(event) {
    if (!(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    set(wheelZoom(zoom, event), {x: event.clientX - rect.left, y: event.clientY - rect.top});
  }
  for (const target of targets)
    target.addEventListener("wheel", onWheel, {passive: false});
  refresh();
  return {
    group: zoomer.group,
    zoom: () => zoom,
    fitted: () => mode === "fit",
    set: value => set(value),
    refresh,
    dispose() {
      observer.disconnect();
      for (const target of targets)
        target.removeEventListener("wheel", onWheel);
    }
  };
}
