import {panelKeys} from "./dock-panels.mjs";
import {icon} from "/kit/icons.mjs";
import {studioIconButton} from "/kit/studio-ui.mjs";

const supportedEvents = ["click", "input", "change"];

function readSteps(data) {
  if (!Array.isArray(data?.steps) || !data.steps.length) throw new Error("온보딩 단계가 없어요.");
  for (const [index, step] of data.steps.entries()) {
    try {
      if (!step?.title || !step.body || typeof step.target !== "string" || !step.target.trim() ||
          (step.includeChildren !== undefined && typeof step.includeChildren !== "boolean"))
        throw Error();
      if (step.panel !== undefined && !panelKeys.includes(step.panel)) throw Error();
      document.querySelector(step.target);
      if (step.trigger !== undefined) {
        if (!supportedEvents.includes(step.trigger?.event)) throw Error();
        document.querySelector(step.trigger.selector ?? step.target);
      }
    } catch {
      throw new Error("온보딩 " + (index + 1) + "단계 설정을 확인하세요.");
    }
  }
  return data.steps;
}

function intersect(a, b) {
  const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
  const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
  return right > left && bottom > top ? {left, right, top, bottom} : null;
}

// 스크롤 패널 밖으로 잘린 자손은 구멍을 뚫지 않는다. overflow가 visible인 축은 부모 밖까지 포함한다.
function visibleRects(viewport) {
  const clips = new Map();
  function childClip(el) {
    if (!el) return viewport;
    if (!clips.has(el)) {
      let clip = childClip(el.parentElement);
      const style = getComputedStyle(el);
      if (clip && (style.overflowX !== "visible" || style.overflowY !== "visible")) {
        const r = el.getBoundingClientRect();
        clip = intersect(clip, {
          left: style.overflowX === "visible" ? clip.left : r.left,
          right: style.overflowX === "visible" ? clip.right : r.right,
          top: style.overflowY === "visible" ? clip.top : r.top,
          bottom: style.overflowY === "visible" ? clip.bottom : r.bottom
        });
      }
      clips.set(el, clip);
    }
    return clips.get(el);
  }
  return el => {
    if (!el || !el.getClientRects().length || getComputedStyle(el).visibility !== "visible") return null;
    const clip = childClip(el.parentElement);
    return clip && intersect(el.getBoundingClientRect(), clip);
  };
}

function placeCard(card, target, action, width, height) {
  const w = card.offsetWidth, h = card.offsetHeight, gap = 8;
  const clamp = (v, limit) => Math.max(gap, Math.min(v, limit - gap));
  const positions = [
    [target.left, target.bottom + gap], [target.left, target.top - h - gap], [target.right + gap, target.top],
    [target.left - w - gap, target.top], [width - w, height - h], [width - w, 0]
  ];
  let best, least = Infinity;
  for (const [x, y] of positions) {
    const left = clamp(x, width - w), top = clamp(y, height - h);
    const box = {left, top, right: left + w, bottom: top + h};
    const overlap = intersect(box, target);
    let score = overlap ? (overlap.right - overlap.left) * (overlap.bottom - overlap.top) : 0;
    if (action && intersect(box, action)) score += width * height;
    if (score < least) {
      best = box;
      least = score;
    }
  }
  card.style.left = best.left + "px";
  card.style.top = best.top + "px";
}

export function createOnboarding({revealPanel, report}) {
  let loading = false, active;
  return async function start() {
    if (loading || active) return;
    loading = true;
    try {
      const response = await fetch(new URL("./onboarding.json", import.meta.url));
      if (!response.ok) throw new Error("온보딩 안내를 불러오지 못했어요.");
      const steps = readSteps(await response.json());
      run(steps);
    } catch (error) {
      active?.();
      report(error.message);
    } finally {
      loading = false;
    }
  };

  function run(steps) {
    const layer = document.querySelector("#onboarding-template").content.firstElementChild.cloneNode(true);
    const card = layer.querySelector("section"), canvas = layer.querySelector("canvas"), ctx = canvas.getContext("2d");
    const back = card.querySelector("[data-tour=\"back\"]"), next = card.querySelector("[data-tour=\"next\"]");
    const missing = card.querySelector(".onboarding-missing"), events = new AbortController();
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let motion, leaving = false;
    let index = 0, frame = 0, advanceTimer, step, observed;
    const resize = new ResizeObserver(schedule);
    const changes = new MutationObserver(records => {
      if (records.some(record => !layer.contains(record.target))) schedule();
    });
    function schedule() {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          draw();
        });
    }
    function draw() {
      const w = layer.clientWidth, h = layer.clientHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const viewport = {left: 0, top: 0, right: w, bottom: h};
      const rect = visibleRects(viewport), target = document.querySelector(step.target), box = rect(target);
      if (observed !== target) {
        if (observed) resize.unobserve(observed);
        if (target) resize.observe(target);
        observed = target;
      }
      const triggers = step.trigger ? document.querySelectorAll(step.trigger.selector ?? step.target) : [];
      const control =
          [...triggers].find(el => !el.matches(":disabled, [aria-disabled=true], [inert], [inert] *") && rect(el));
      const unavailable = !box || Boolean(step.trigger && !control);
      missing.hidden = !unavailable;
      next.hidden = !!step.trigger && !unavailable;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(0,0,0,0.52)";
      ctx.fillRect(0, 0, w, h);
      function expose(r) {
        ctx.clearRect(r.left, r.top, r.right - r.left, r.bottom - r.top);
      }
      if (box) {
        expose(box);
        // 양쪽 축이 잘리는 패널에서는 부모를 밝히면 보이는 자손이 전부 포함된다.
        const style = getComputedStyle(target);
        const inspectChildren =
            step.includeChildren === false || style.overflowX === "visible" || style.overflowY === "visible";
        for (const child of inspectChildren ? target.querySelectorAll("*") : []) {
          const r = rect(child);
          if (!r) continue;
          if (step.includeChildren === false) {
            const inner = intersect(r, box);
            if (inner) {
              expose(inner);
              ctx.fillRect(inner.left, inner.top, inner.right - inner.left, inner.bottom - inner.top);
            }
          } else if (r.left < box.left || r.top < box.top || r.right > box.right || r.bottom > box.bottom)
            expose(r);
        }
        ctx.strokeStyle = getComputedStyle(card).getPropertyValue("--accent").trim();
        ctx.lineWidth = 2;
        ctx.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
      }
      placeCard(card, box || viewport, rect(control), w, h);
      return control;
    }
    function fade(from, to, duration) {
      motion?.cancel();
      motion = layer.animate([{opacity: from}, {opacity: to}], {duration, easing: "ease-out", fill: "both"});
      return motion;
    }
    function showStep(i) {
      const opening = !step;
      leaving = false;
      motion?.cancel();
      index = i;
      step = steps[i];
      if (step.panel) revealPanel(step.panel);
      document.querySelector(step.target)?.scrollIntoView({block: "nearest", inline: "nearest"});
      card.querySelector(".onboarding-progress").textContent = (i + 1) + " / " + steps.length;
      card.querySelector("h2").textContent = step.title;
      card.querySelector("p").textContent = step.body;
      back.hidden = i === 0;
      next.textContent = i === steps.length - 1 ? "완료" : "다음";
      const control = draw();
      (control || next).focus({preventScroll: true});
      if (!reducedMotion.matches) fade(0, 1, opening ? 140 : 100);
    }
    function enter(i) {
      clearTimeout(advanceTimer);
      if (leaving) return;
      if (i === steps.length) {
        stop();
        return;
      }
      if (!step || reducedMotion.matches) {
        showStep(i);
        return;
      }
      leaving = true;
      fade(Number(getComputedStyle(layer).opacity), 0, 70).onfinish = () => showStep(i);
    }
    function triggered(event) {
      if (leaving || event.type !== step.trigger?.event || layer.contains(event.target) || !next.hidden) return;
      if (!event.target.closest?.(step.trigger.selector ?? step.target)) return;
      // 실제 버튼 동작과 DOM 갱신을 먼저 마친다. 같은 클릭은 한 단계에서만 사용한다.
      clearTimeout(advanceTimer);
      advanceTimer = setTimeout(() => enter(index + 1), 0);
    }
    function escape(e) {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      stop();
    }
    function stop() {
      clearTimeout(advanceTimer);
      cancelAnimationFrame(frame);
      if (motion) {
        motion.onfinish = null;
        motion.cancel();
      }
      changes.disconnect();
      resize.disconnect();
      events.abort();
      layer.remove();
      active = null;
      document.querySelector("#menubar .mb-top:last-child")?.focus({preventScroll: true});
    }
    active = stop;
    document.body.append(layer);
    const options = {capture: true, signal: events.signal};
    reducedMotion.addEventListener("change", () => {
      if (reducedMotion.matches && motion?.playState === "running") motion.finish();
    }, options);
    for (const type of supportedEvents)
      document.addEventListener(type, triggered, options);
    window.addEventListener("keydown", escape, options);
    const preview = document.getElementById("frame");
    const bindPreview = () => preview.contentWindow.addEventListener("keydown", escape, options);
    if (preview) {
      bindPreview();
      preview.addEventListener("load", bindPreview, options);
    }
    window.addEventListener("scroll", schedule, options);
    window.addEventListener("resize", schedule, options);
    window.addEventListener("pagehide", stop, options);
    matchMedia("(max-width:900px)").addEventListener("change", () => {
      if (step.panel) revealPanel(step.panel);
      schedule();
    }, options);
    back.onclick = () => enter(index - 1);
    next.onclick = () => enter(index + 1);
    card.querySelector("header").append(studioIconButton(
        icon("clear"), "가이드 닫기", stop,
        {class: "ui-icon-quiet ui-icon-compact ui-icon-plain", "data-tour": "exit", "data-tip": null}));
    resize.observe(card);
    changes.observe(document.body, {childList: true, subtree: true, attributes: true});
    enter(0);
  }
}
