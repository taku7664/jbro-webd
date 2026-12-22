import {studioElement as el, radioChoiceGroup, studioIconButton} from "/kit/studio-ui.mjs";
import {pointerDrag} from "/kit/pointer-drag.mjs";
import {selectInput} from "/kit/form-fields.mjs";
import {stateIconName} from "/kit/state-icons.mjs";
import {icon as uiIcon} from "/kit/icons.mjs";
import {findStates, revertWebdState} from "./states.mjs";
import {animInfo, seekAnimations, frameTimes, FPS_CHOICES} from "./anim.mjs";
import {previewTarget} from "./preview-input.mjs";

/** 상태 타임라인(플래시 버튼의 Up·Over·Down처럼) @param {object} view @returns {object} */
export function createTimeline(view) {
  const {$, ID, S, flash, label} = view;
  // ---------- 상태 타임라인(플래시 버튼의 Up·Over·Down처럼) ----------
  // CSS에서 찾은 상태를 미리보기 위 한 줄에 칸으로 늘어놓고, 고른 칸의 상태를 미리보기에 건다.
  // 상태는 고른 컨트롤 하나(없으면 대표 대상)에 걸고 입력 이벤트도 실행한다. 내보내기는 CSS 상태 캡처만 지원한다.

  let statesTimer = null;
  function scheduleStates() {
    clearTimeout(statesTimer);
    statesTimer = setTimeout(detectStates, 350);
  }
  function detectStates() {
    if (!view.doc?.body || !S.editable) {
      S.states = [];
      renderTimeline();
      return;
    }
    view.previewInput?.clear();
    revertWebdState(S.stateUndo);
    S.stateUndo = [];
    let found = [];
    try {
      found = findStates(S.styles, view.doc);
    } catch (e) {
      console.warn("상태 찾기 실패", e);
    }
    S.states = found;
    if (!found.some((s) => s.key === S.stateKey)) S.stateKey = "normal";
    applyPreviewState();
    renderTimeline();
  }
  /** 지금 고른 상태를 미리보기에 다시 건다(고른 요소가 바뀌거나 구조가 바뀌었을 때도) */
  function applyPreviewState() {
    revertWebdState(S.stateUndo);
    S.stateUndo = [];
    const st = S.states.find((s) => s.key === S.stateKey);
    if (st && view.doc?.body) {
      view.previewInput?.apply(st.tokens, S.selected);
    } else
      view.previewInput?.clear();
    view.needDraw = true;
    refreshAnim();
  }

  // ---------- 프레임 줄(애니메이션) ----------
  // 상태를 걸거나 CSS를 고치면 애니메이션이 새로 시작하므로 한 프레임 뒤에 다시 읽고, 멈춤 중이면 그 칸 시각으로 다시 옮긴다.
  // 프레임 줄의 초당 프레임. 미리보기 설정이라 저장하지 않는다.
  let fpsChoice = 24;
  const animFps = () => fpsChoice;
  const animTimes = () => frameTimes(S.anim.length, animFps(), 120);
  let animTimer = null;
  function refreshAnim() {
    // 화면이 가려져도(백그라운드 탭) 돌도록 rAF 대신 짧은 타이머로
    clearTimeout(animTimer);
    animTimer = setTimeout(() => {
      if (!view.doc) return;
      S.anim = animInfo(view.doc);
      const n = animTimes().times.length;
      if (S.frame >= n) S.frame = 0;
      if (!S.playing && S.anim.length) seekAnimations(view.doc, animTimes().times[S.frame]);
      renderTimeline();
    }, 40);
  }
  function seekFrame(i) {
    const times = animTimes().times;
    S.playing = false;
    S.frame = Math.max(0, Math.min(times.length - 1, i));
    seekAnimations(view.doc, times[S.frame]);
    view.needDraw = true;
    markFrame();
  }
  function togglePlay() {
    S.playing = !S.playing;
    if (S.playing)
      seekAnimations(view.doc, null);
    else
      seekFrame(currentFrame());
    renderTimeline();
  }
  /** 재생 중 지금 몇 번째 칸인지(가장 긴 애니메이션의 시각 기준) */
  function currentFrame() {
    if (!view.doc || !S.anim.length) return 0;
    const a = view.doc.getAnimations()
                  .filter((x) => x.animationName != null)
                  .sort((p, q) => (q.effect?.getTiming?.().duration || 0) - (p.effect?.getTiming?.().duration || 0))[0];
    const ct = Number(a?.currentTime) || 0;
    return Math.floor((ct % S.anim.length) / (1000 / animFps())) % Math.max(1, animTimes().times.length);
  }
  function markFrame() {
    const f = S.playing ? currentFrame() : S.frame;
    const btn = $("timeline").querySelector(".tl-play");
    if (btn && btn.getAttribute("aria-pressed") !== String(S.playing)) {
      btn.replaceChildren(uiIcon(S.playing ? "pause" : "play"));
      btn.setAttribute("aria-pressed", String(S.playing));
      btn.setAttribute("aria-label", S.playing ? "멈춤" : "재생");
      btn.setAttribute("data-tip", S.playing ? "멈춤" : "재생");
    }
    for (const c of $("timeline").querySelectorAll(".tl-frame"))
      c.setAttribute("aria-current", String(Number(c.dataset.i) === f));
    const out = $("timeline").querySelector(".tl-frame-no");
    if (out) out.textContent = `${f + 1}/${animTimes().times.length}`;
  }
  (function tick() {
    if (S.playing && S.anim.length) markFrame();
    requestAnimationFrame(tick);
  })();
  function setPreviewState(key) {
    if (key !== "normal" && !S.states.some((s) => s.key === key)) return;
    S.stateKey = key;
    applyPreviewState();
    renderTimeline();
    view.renderPanel();
  }
  function replayPreviewClick() {
    if (!view.doc?.body) return;
    S.stateKey = "normal";
    const target = view.previewInput.click(S.selected);
    if (!target) {
      flash("클릭할 수 있는 요소를 선택하세요.");
      return;
    }
    view.needDraw = true;
    refreshAnim();
    renderTimeline();
    view.renderPanel();
  }
  function resetPreview() {
    view.previewInput?.clear();
    S.stateKey = "normal";
    S.playing = true;
    S.frame = 0;
    // CSS/구조 편집과 초안은 유지하고 컴포넌트 JS 실행 상태만 새로 시작한다.
    $("frame").src = `/lib/${encodeURIComponent(ID)}/component.html?h=${S.hash}`;
  }
  let scrub;
  function renderTimeline() {
    scrub?.dispose();
    scrub = null;
    const root = $("timeline");
    if (!root) return;
    const cells = [{key: "normal", label: "기본", tokens: []}, ...S.states];
    const row = radioChoiceGroup(
        "미리보기 상태", "tl-cells", cells.map(s => {
          const glyph = stateIconName(s.key);
          const how = s.tokens
                          .map(
                              (t) => t.kind === "pseudo" ? `:${t.name}` :
                                  t.kind === "attr" ? `[${t.name}="${t.value}"]` :
                                                      `.${t.name}`)
                          .join(" + ");
          return {
            value: s.key,
            label: s.label,
            attrs: {
              class: "ui-choice tl-cell" + (glyph ? " tl-symbol" : "") + (s.combo ? " is-combo" : ""),
              "data-tip": s.key === "normal" ? "기본" : s.label + "\n" + how,
              "data-key": s.key,
            },
            content: [glyph ? uiIcon(glyph) : el("span", {class: "tl-name", text: s.label})]
          };
        }),
        S.stateKey, setPreviewState,
        next => { $("timeline").querySelector(`.tl-cell[data-key="${CSS.escape(next.dataset.key)}"]`)?.focus(); });
    const target = view.previewInput?.target || (view.doc?.body ? previewTarget(view.doc, [], S.selected) : null);
    const scope = target ? label(target) : "대상 없음";
    // 상태 규칙이 없으면 상태 칸을 아예 그리지 않는다(빈 안내 없이 조작 버튼만)
    $("preview-state-row")
        .replaceChildren(
            ...(S.states.length ? [el("span", {class: "tl-label", text: "상태"}), row] : []),
            el("div", {class: "tl-tools", role: "group", "aria-label": "미리보기 조작"},
               studioIconButton(uiIcon("pick"), "클릭 재생", replayPreviewClick, {
                 class: "ui-icon-quiet ui-icon-compact",
                 "data-action": "replay-click",
                 disabled: !target,
                 "data-tip": "클릭 재생\n" + scope
               }),
               studioIconButton(
                   uiIcon("reset"), "미리보기 초기화", resetPreview,
                   {class: "ui-icon-quiet ui-icon-compact", "data-action": "reset-preview"})),
        );
    const frames = $("preview-frames");
    frames.hidden = !S.anim.length;
    frames.replaceChildren(...(S.anim.length ? [frameRow()] : []));
    markFrame();
  }

  /** 프레임 줄: ▶/❚❚, fps, 프레임 칸(플래시 타임라인처럼 5칸마다 번호). 칸을 누르면 그 시각에 멈춤 */
  function frameRow() {
    const r = el("div", {class: "tl-row tl-frames-row"}, el("span", {class: "tl-label", text: "프레임"}));
    const {times, clipped, total} = animTimes();
    const fps = animFps();
    const cells = el("div", {class: "tl-frames", role: "group", "aria-label": "애니메이션 프레임"});
    times.forEach(
        (tm, i) => cells.append(
            el("button", {
              type: "button",
              class: "tl-frame" + (i % 5 === 4 ? " is-fifth" : ""),
              "data-i": String(i),
              "data-tip": `${i + 1}프레임\n${Math.round(tm)}ms`,
              "aria-label": `${i + 1}프레임`,
              onclick: () => seekFrame(i)
            },
               i === 0 || i % 5 === 4 ? el("span", {text: String(i + 1)}) : null)));
    // 끌어서 훑기(플래시 재생헤드처럼): 누른 채 좌우로 움직이면 지나가는 칸 시각으로 멈춤. 줄 끝에 닿으면 저절로 스크롤
    function seekAt(x) {
      const r = cells.getBoundingClientRect();
      if (x > r.right - 12)
        cells.scrollLeft += 10;
      else if (x < r.left + 12)
        cells.scrollLeft -= 10;
      const w = cells.firstElementChild?.getBoundingClientRect().width || 13;
      const i = Math.max(0, Math.min(times.length - 1, Math.floor((x - r.left + cells.scrollLeft) / w)));
      if (i !== last) {
        last = i;
        seekFrame(i);
      }
    }
    let last, lastX;
    function finish(timer) {
      clearInterval(timer);
      document.body.classList.remove("tl-scrubbing");
      cells.children[last]?.focus({preventScroll: true});
    }
    scrub = pointerDrag(cells, {
      start(event) {
        event.preventDefault();
        last = -1;
        lastX = event.clientX;
        document.body.classList.add("tl-scrubbing");
        seekAt(lastX);
        return setInterval(() => {
          const r = cells.getBoundingClientRect();
          if (lastX > r.right - 12 || lastX < r.left + 12) seekAt(lastX);
        }, 40);
      },
      move(event) {
        lastX = event.clientX;
        seekAt(lastX);
      },
      end: (_, timer) => finish(timer),
      cancel: finish
    });
    cells.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      e.stopPropagation();
      const n = times.length, i = ((S.playing ? currentFrame() : S.frame) + (e.key === "ArrowRight" ? 1 : n - 1)) % n;
      seekFrame(i);
      cells.querySelector(`.tl-frame[data-i="${i}"]`)?.focus();
    });
    const fpsSel = selectInput(FPS_CHOICES.map(v => [String(v), v + "fps"]), String(fps), value => {
      fpsChoice = Number(value);
      S.frame = 0;
      refreshAnim();
    }, {class: "ui-select tl-fps", "aria-label": "초당 프레임"});
    r.append(
        studioIconButton(
            uiIcon(S.playing ? "pause" : "play"), S.playing ? "멈춤" : "재생", togglePlay,
            {class: "tl-play ui-icon-compact", "aria-pressed": String(S.playing)}),
        cells,
        el("span", {class: "tl-scope tl-frame-info"}, el("output", {class: "tl-frame-no"}),
           ` · ${S.anim.names.slice(0, 3).join(", ")} · ${Math.round(S.anim.length)}ms${
               clipped ? ` (앞 ${times.length}/${total}칸)` : ""} · `,
           fpsSel),
    );
    return r;
  }

  return {scheduleStates, detectStates, applyPreviewState, refreshAnim, setPreviewState, renderTimeline};
}
