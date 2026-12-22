import {createEditorMenus, keys} from "./editor-menus.mjs";
import {createHierarchyCommands} from "./hierarchy-commands.mjs";
import {createTimeline} from "./timeline.mjs";
import {createStylePanel} from "./style-panel.mjs";
import {createHierarchyMove} from "./hierarchy-move.mjs";
import {createHierarchyTree} from "./hierarchy-tree.mjs";
import {createDockWorkspace} from "/kit/dock-workspace.mjs";
import {dockConfig, panelKeys} from "./dock-panels.mjs";
import {studioElement as el, showShortcutHelp, openMenu as showMenu} from "/kit/studio-ui.mjs";
import {segments, moreMenuButton} from "/kit/studio-controls.mjs";

import {createCanvasView} from "./canvas-view.mjs";
import {elementMenuHeading} from "/kit/element-heading.mjs";
import {createHistory, historyKey} from "/kit/history.mjs";
// editor-app.mjs — 컴포넌트 CSS 편집 화면. editor-server.mjs가 같은 출처로 내준다.
// 사용자가 CSS를 직접 고친다: 요소를 골라 걸린 규칙의 속성·값을 고치거나(스타일 탭), <style> 원문을 바로 고친다(CSS 전체 탭).
// 고치는 대로 미리보기에 반영하고, 저장해야 파일(새 버전)에 남는다. 박스 모델(margin·border·padding·content)은 색으로 겹쳐 보여 준다.

import {parseCss} from "./css-model.mjs";
import {openDialog, toast, copyText as kitCopyText} from "/kit/feedback.mjs";
import {editingField, matchShortcut} from "/kit/shortcuts.mjs";
import {initOverlayScrollbar} from "/kit/scrollbar.mjs";
import {initTooltips} from "/kit/tooltip.mjs";
import {icon as uiIcon} from "/kit/icons.mjs";
import {createThemePicker} from "/kit/ui-themes.mjs";
import {createMenubar} from "/kit/menubar.mjs";
import {offerMenus} from "/kit/hosted-menus.mjs";
import {detachPointer, rewriteStateSelectors} from "./states.mjs";
import {createPreviewInput} from "./preview-input.mjs";

import {createHtmlReview} from "./html-review.mjs";
import {reviewControls} from "./review-ui.mjs";
import {createGuidelinesPanel} from "./guidelines-panel.mjs";
import {createReviewPanel} from "./review-panel.mjs";
import {createCommentPopup} from "./comment-popup.mjs";
import {createCanvasMarquee, combineMode, combineSelection} from "./canvas-marquee.mjs";
import {createCssWriter} from "./element-css.mjs";
import {createElementMove} from "./element-move.mjs";
import {createElementResize, resizeHandles} from "./element-resize.mjs";
import {localIso as nowLocal} from "./version-time.mjs";
import {createOnboarding} from "./onboarding.mjs";
import {applyComponentSheet, applyTokenSheet, applyViewSheet} from "./token-sheet.mjs";
import {createTokenPanel} from "./token-panel.mjs";
import {createTokenTable} from "./token-table.mjs";
import {createComponentPanel} from "./component-panel.mjs";
import {matrixHtml} from "./component-matrix.mjs";
import {readStored, writeStored} from "/kit/storage.mjs";
import {breakpoints, createResponsiveFrames} from "./responsive-frames.mjs";
import {createBreakpointBar} from "./breakpoint-bar.mjs";
import {gridTracks} from "./layout-model.mjs";
import {createHardcodePanel} from "./hardcode-panel.mjs";
import {createExtractPanel} from "./extract-panel.mjs";

const $ = (id) => document.getElementById(id);
const TOKEN = new URLSearchParams(location.search).get("t") || "";
const ID = decodeURIComponent(location.pathname.split("/").filter(Boolean)[1] || "");
const HIDDEN_ATTR = "data-webd-hidden";
// 커서가 고른 요소 위에 있다는 표시. 미리보기 문서에만 붙고 저장하지 않는다.
const MOVE_ATTR = "data-webd-move";
// 끄는 요소가 화면에서 이만큼 가까워지면 정렬선에 붙는다.
const SNAP_PX = 6;
const NUDGE_PX = 1, NUDGE_FAR_PX = 10;
const ARROWS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
};
const STATE_PSEUDO = /:(hover|focus|focus-visible|focus-within|active|visited|target)\b/g;

const S = {
  // tokens: 라이브러리 토큰 { css, stored, project, kept, problems } (token-sheet.mjs). 프로젝트 밖이면 저장된 블록
  tokens: null,
  meta: null,
  source: "",
  hash: "",
  saved: [],
  styles: [],
  log: [],
  // pick: 켜져 있으면 미리보기에서 왼쪽 클릭 = 요소 선택(기본). 끄면 컴포넌트를 직접 조작한다.
  // marquee: 캔버스 끌기 선택 중 미리 보여 줄 요소들(손을 떼면 선택이 된다)
  secondary: new Set(),
  selected: null,
  selPath: null,
  hovered: null,
  marquee: null,
  // 옮기거나 크기를 바꾸는 동안 그릴 정렬선(snap-lines.mjs)
  guides: [],
  pick: true,
  all: false,
  editable: true,
  editing: null,
  conflict: false,
  // 캔버스 보기: x·y = 캔버스 왼쪽 위의 무대 안 위치(px), z = 배율
  view: {x: 0, y: 0, z: 1},
  viewSet: false,
  // 구조 편집: 원문을 따로 읽은 문서(model)를 고치고 미리보기에 옮긴다. 저장할 때만 <body> 안쪽을 바꿔 넣는다.
  model: null,
  savedBody: "",
  struct: {ok: false, reason: "아직 불러오는 중이에요."},
  // 상태(타임라인): CSS에서 찾은 상태 목록과 지금 미리보기에 건 상태. 미리보기에만 걸고 저장 파일에는 남지 않는다.
  states: [],
  stateKey: "normal",
  stateUndo: [],
  // 프레임 줄: 지금 상태에서 도는 CSS 애니메이션. playing이면 그대로 재생, 아니면 frame 칸 시각에 멈춤.
  anim: {length: 0, count: 0, names: []},
  playing: true,
  frame: 0,
};
// 되돌리기 기록은 공용 kit history.mjs(200단계). 되돌리면 applyEntry가 돌려준 반대 방향 칸이 다른 줄에 쌓인다.
const journal = createHistory({limit: 200, apply: (entry) => applyEntry(entry)});
const CLIP_KEY = "webd-editor-clipboard";
// 컴포넌트 표시(마스터·인스턴스). 계층에서 파란 글자로 보인다.
const COMPONENT_ATTR = "data-webd-component";
let win = null, doc = null, styleEls = [], needDraw = true, heightWatch = null;
let previewInput = null;
// 명시적인 펼침/접힘은 재렌더해도 유지한다. SVG 정의는 처음에만 접는다.
const treeExpansion = new Map();
const treeObserver = new MutationObserver(refreshTree);

import {createDocumentEditor} from "./document-editor.mjs";
import {systemBuildMessage} from "./system-message.mjs";
const {
  api,
  save,
  saveAs,
  canSave,
  load,
  listen,
  updateState,
  banner,
  bodyChanged,
  originTarget,
  sourceWithEdits,
  discardAndReload,
  isDirty,
  setState,
  scheduleDraft,
  settingsChanged,
  setComponents,
  refreshTokens,
  componentMap,
  setGuideDirty
} = createDocumentEditor({
  $,
  S,
  ID,
  TOKEN,
  journal,
  nowLocal,
  setupViewports,
  pushUndo,
  structureEntry,
  syncLive,
  afterChange,
  pathOf,
  flash,
  commitEditing: (...args) => commitEditing(...args),
  refreshLibInfo,
  get guides() {
    return guides
  },
  get review() {
    return review
  },
  tokensChanged: () => {
    tokenTable?.refresh();
    tokenPanel?.render();
    document.dispatchEvent(new Event("webd-styles-changed"));
  },
  componentsChanged: () => {
    if (dock?.visible().includes("components")) componentPanel?.render();
  },
  flush: () => Promise.resolve()
});
/** 바꾸기 전 상태를 되돌리기 목록에 넣는다. */
// 기록 한 칸은 CSS 변경 { styles, log }, 구조 변경 { dom, … }, 선택 변경 { selectionPaths } 가운데 하나다.
function pushUndo(entry) {
  journal.record(entry);
}
function record(pre = S.styles) {
  pushUndo({styles: pre.slice(), log: S.log.slice()});
}
function afterChange({panel = true} = {}) {
  applyStyles();
  updateState();
  scheduleDraft();
  document.dispatchEvent(new Event("webd-styles-changed"));
  if (panel) {
    renderPanel();
    renderBlocks();
  }
}
/** 구조를 바꾸기 전 모습. 펼침 상태는 경로로 기억하므로 구조와 함께 되돌린다. */
function structureEntry() {
  return {
    dom: S.model.body.innerHTML,
    selectionPaths: selectionPaths(),
    styles: S.styles.slice(),
    log: S.log.slice(),
    expansion: [...treeExpansion]
  };
}
/** 기록 한 칸을 적용하고, 그 반대 방향 칸을 돌려준다. */
function applyEntry(entry) {
  if ("dom" in entry) {  // 구조 변경(요소 추가·삭제·붙여넣기 등). 같이 바뀐 CSS도 함께 되돌린다
    const cur = structureEntry();
    treeExpansion.clear();
    for (const [path, open] of entry.expansion)
      treeExpansion.set(path, open);
    S.model.body.innerHTML = entry.dom;
    S.styles = entry.styles;
    S.log = entry.log;
    syncLive(entry.selectionPaths.at(-1), entry.selectionPaths.slice(0, -1));
    afterChange();
    return cur;
  }
  if (entry.selectionPaths) {
    const cur = {selectionPaths: selectionPaths()};
    setSelection(entry.selectionPaths.map(resolvePath).filter(Boolean), {record: false});
    return cur;
  }
  if (entry.visibilityPath) {
    const cur = {
      visibilityPath: entry.visibilityPath,
      hidden: modelAt(entry.visibilityPath).hasAttribute(HIDDEN_ATTR),
      log: S.log.slice()
    };
    S.log = entry.log;
    setElementHidden(entry.visibilityPath, entry.hidden);
    return cur;
  }
  const cur = {styles: S.styles.slice(), log: S.log.slice()};
  S.styles = entry.styles;
  S.log = entry.log;
  afterChange();
  return cur;
}
function undo() {
  if (S.editing) commitEditing();
  if (!journal.can("undo")) return;
  journal.run("undo");
  updateState();
}
function redo() {
  if (S.editing) commitEditing();
  if (!journal.can("redo")) return;
  journal.run("redo");
  updateState();
}

// ---------- 미리보기 ----------

const norm = (s) => String(s).replace(/\r\n?/g, "\n");
function applyStyles() {
  if (!S.editable) return;
  let changed = false;
  // 미리보기에는 상태 가상 클래스를 :is(:hover,[data-webd-hover])로 바꿔 넣는다(타임라인에서 상태를 걸 수 있게). 저장·원문은 그대로.
  styleEls.forEach((el, i) => {
    const rewritten = rewriteStateSelectors(S.styles[i]);
    const live = S.isPointerDetached ? detachPointer(rewritten) : rewritten;
    if (norm(el.textContent) !== norm(live)) {
      el.textContent = live;
      changed = true;
    }
  });
  needDraw = true;
  if (changed) scheduleStates();
}
/**
 * 요소를 옮기고 크기를 바꾸는 동안 미리보기의 호버·누름을 끈다. 커서가 올라가 있으면 호버 값으로 재고 호버 규칙만 고쳐서,
 * 커서가 벗어나는 순간 요소가 옛 자리로 돌아간다. 돌아오는 transition의 중간 값을 재지 않게 바로 끝낸다.
 */
function detachPointerStates() {
  if (S.isPointerDetached) return;
  S.isPointerDetached = true;
  const still = new win.CSSStyleSheet();
  still.replaceSync("*, *::before, *::after { transition: none !important; }");
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, still];
  applyStyles();
  doc.documentElement.getBoundingClientRect();
  doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(sheet => sheet !== still);
}
function attachPointerStates() {
  S.isPointerDetached = false;
  applyStyles();
}
/** begin으로 시작한 조작이 끝날 때까지 호버·누름을 꺼 둔다. */
function withoutPointerStates(begin) {
  detachPointerStates();
  const session = begin();
  const end = finish => () => {
    finish();
    attachPointerStates();
  };
  return {update: session.update, commit: end(session.commit), cancel: end(session.cancel)};
}

// 캔버스(뷰포트) 높이. 저장 크기의 높이를 쓴다(sizeCanvas).
let baseHeight = 720;
/** 미리보기 폭 목록: 저장 폭(기본)과 프로젝트 브레이크포인트 토큰(없으면 375·768·1440), 폭 순서 */
function widthChoices(saved) {
  const list = breakpoints(S.tokens?.list).filter(({width}) => width !== saved);
  return [...list, {name: "기본", width: saved}].sort((a, b) => a.width - b.width);
}
function setupViewports(vp) {
  const sel = $("vp");
  const saved = vp?.width || 1200;
  baseHeight = vp?.height || 720;
  for (const {name, width} of widthChoices(saved))
    sel.append(new Option(`${width}px · ${name}`, String(width)));
  sel.value = String(saved);
  const apply = () => {
    $("canvas").style.width = sel.value + "px";
    sizeCanvas();
    if (S.viewSet)
      fitView(true);
    else {
      S.viewSet = true;
      requestAnimationFrame(() => fitView(true));
    }
  };
  sel.addEventListener("change", () => {
    apply();
    responsive.update();
    breakpointBar.render();
    requestAnimationFrame(() => {
      if (visiblePanels.has("rules") && S.selected) renderPanel();
    });
  });
  apply();
  breakpointBar.render();
}
/**
 * 캔버스는 브라우저 창처럼 저장 폭 × 저장 높이로 두고, 페이지는 그 안에서 스크롤한다. 그래야 100vh 같은
 * 뷰포트 단위와 화면 높이에 기대는 CSS가 실제 브라우저와 같게 그려진다. 이름표(마스터 이름 포함)도 여기서 맞춘다.
 */
function sizeCanvas() {
  const canvas = $("canvas");
  const before = canvas.style.height;
  const height = baseHeight;
  canvas.style.height = height + "px";
  needDraw = true;
  const width = $("vp").value;
  $("preview-size").textContent = `${width} × ${height}px`;
  const name = $("vp").selectedOptions[0]?.textContent.split(" · ")[1] ?? "";
  // 마스터 문서는 캔버스 이름표에 마스터 이름을 단다(인스턴스와 구분)
  const master = S.components?.self;
  $("canvas-label")
      .replaceChildren(...(master ? [uiIcon("component"), ` ${master} · `] : []), name ? `${name} · ${width}` : width);
  $("canvas-label").classList.toggle("is-master", Boolean(master));
  if (before !== canvas.style.height) {
    needDraw = true;
    refreshView();
  }
}

const {canvasSize, applyView, fitView, refreshView, zoomTo, zoomStep, stagePoint, onWheel} = createCanvasView({
  $,
  S,
  extent: () => responsive?.extent() ?? {w: 0, h: 0},
  invalidate() {
    needDraw = true
  }
});
// 반응형 프레임: 편집하는 미리보기 옆에 다른 브레이크포인트 폭을 읽기 전용으로 나란히(보기 메뉴)
const responsive = createResponsiveFrames({
  $,
  S,
  ID,
  sourceWithEdits,
  baseHeight: () => baseHeight,
  onResize: fit => requestAnimationFrame(() => {
    if (fit)
      fitView(true);
    else
      refreshView();
    breakpointBar.render();
  }),
  pick: width => {
    $("vp").value = String(width);
    $("vp").dispatchEvent(new Event("change"));
  }
});
const breakpointBar = createBreakpointBar({$, responsive});
// 투명 격자 배경(보기 메뉴): 투명하게 둔 영역을 확인할 때만 켠다. 기본은 웹 페이지 바탕
const CHECKER_KEY = "webd-studio-canvas-checker";
$("canvas").classList.toggle("ui-checkerboard", readStored(CHECKER_KEY, false) === true);
function toggleChecker() {
  const on = $("canvas").classList.toggle("ui-checkerboard");
  writeStored(CHECKER_KEY, on);
}
let pan = null, spaceDown = false, suppressMenu = false, pickSheet = null;
/**
 * 요소 선택 중에는 미리보기 안 모든 요소가 클릭을 받게 한다. 장식 층에 pointer-events: none이 걸려 있으면
 * 클릭이 그 요소를 지나 body가 골라지기 때문이다. 문서에 <style>을 넣지 않고 adoptedStyleSheets로 걸어
 * CSS 편집(style 요소 목록)과 저장 파일에는 영향이 없다.
 */
let hiddenSheet = null;
function applyPickCss() {
  if (!doc || !win) return;
  try {
    if (!pickSheet || pickSheet._win !== win) {
      pickSheet = new win.CSSStyleSheet();
      pickSheet.replaceSync(
          "*, *::before, *::after { pointer-events: auto !important; }" +
          `:root[${MOVE_ATTR}] * { cursor: move !important; }`);
      pickSheet._win = win;
    }
    // 눈으로 숨긴 요소: 자리는 그대로 두고 안 보이게(내보내기 capture.mjs도 같은 규칙)
    if (!hiddenSheet || hiddenSheet._win !== win) {
      hiddenSheet = new win.CSSStyleSheet();
      hiddenSheet.replaceSync(
          `[${HIDDEN_ATTR}], [${HIDDEN_ATTR}] *, [${HIDDEN_ATTR}]::before, [${HIDDEN_ATTR}]::after, [${
              HIDDEN_ATTR}] *::before, [${HIDDEN_ATTR}] *::after { visibility: hidden !important; }`);
      hiddenSheet._win = win;
    }
    const rest = [...doc.adoptedStyleSheets].filter((s) => s !== pickSheet && s !== hiddenSheet);
    doc.adoptedStyleSheets = S.pick ? [...rest, hiddenSheet, pickSheet] : [...rest, hiddenSheet];
  } catch {}
}
/** 눈: 요소 숨기기·보이기. 구조 변경 한 칸(되돌리기 가능)이고, 저장하면 data-webd-hidden이 파일에 남아 내보내기에도 적용된다 */
function toggleHidden(path) {
  if (!path) return;
  if (!S.struct.ok) {
    flash(S.struct.reason);
    return;
  }
  const m = modelAt(path);
  if (!m || m === S.model.body) return;
  const on = !m.hasAttribute(HIDDEN_ATTR);
  if (S.editing) commitEditing();
  pushUndo({visibilityPath: path, hidden: !on, log: S.log.slice()});
  S.log.push({at: nowLocal(), kind: on ? "element-hide" : "element-show", label: label(m)});
  setElementHidden(path, on);
  const parent = m.parentElement?.closest(`[${HIDDEN_ATTR}]`);
  flash(
      !on && parent ? `${label(m)} 자체 숨김 해제 · ${label(parent)}에서 숨김` :
                      `${on ? "숨김" : "보임"}: ${label(m)}${on ? " · 내보내기에도 적용" : ""}`);
}
function setElementHidden(path, hidden) {
  modelAt(path).toggleAttribute(HIDDEN_ATTR, hidden);
  const node = resolvePath(path);
  node?.toggleAttribute(HIDDEN_ATTR, hidden);
  const item = $("tree").querySelector(`.tree-item[data-path="${path.join(".")}"]`);
  if (node && item) {
    updateTreeEye(item, node);
    for (const child of item.querySelectorAll(".tree-item")) {
      updateTreeEye(child, resolvePath(child.dataset.path.split(".").map(Number)));
    }
  }
  needDraw = true;
  afterChange();
}
addEventListener("keydown", (e) => {
  if (e.code === "Space" && !editingField(document.activeElement) && document.activeElement?.tagName !== "BUTTON") {
    spaceDown = true;
    document.body.classList.add("space-pan");
  }
});
addEventListener("keyup", (e) => {
  if (e.code === "Space") {
    spaceDown = false;
    document.body.classList.remove("space-pan");
  }
});
/**
 * 입력 위치를 바깥 창 좌표로. 미리보기(iframe) 안에서 온 입력은 캔버스의 지금 위치·배율로 바꾼다.
 * screenX는 쓰지 않는다: 확대(transform)된 iframe 안과 바깥의 screenX가 화면 배율에 따라 서로 어긋나
 * 두 곳에서 번갈아 받으면 캔버스가 떨리며 튄다.
 */
function windowPoint(e, fromDoc) {
  if (!fromDoc) return {x: e.clientX, y: e.clientY};
  const fr = $("frame").getBoundingClientRect();
  return {x: fr.left + e.clientX * S.view.z, y: fr.top + e.clientY * S.view.z};
}
/** 끌기 시작. 오른쪽은 움직여야 이동이 되고, 안 움직이고 떼면 메뉴(contextmenu)로 넘긴다 */
function panStart(e, fromDoc = false) {
  const isPan = e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown);
  if (!isPan) return false;
  const p = windowPoint(e, fromDoc);
  pan = {sx: p.x, sy: p.y, x: S.view.x, y: S.view.y, moved: false, button: e.button};
  if (e.button !== 2) e.preventDefault();
  return true;
}
function panMove(e, fromDoc = false) {
  if (!pan) return;
  const p = windowPoint(e, fromDoc);
  const dx = p.x - pan.sx, dy = p.y - pan.sy;
  if (!pan.moved && Math.hypot(dx, dy) < 4) return;
  if (!pan.moved) {
    pan.moved = true;
    document.body.classList.add("panning");
  }
  S.view.x = pan.x + dx;
  S.view.y = pan.y + dy;
  applyView();
}
/**
 * 선택 모드(요소 고르기·영역 표시) ↔ 보기 모드(실제 화면처럼: 표시를 끄고 호버·누름을 컴포넌트가 그대로 받음).
 * 위쪽 '요소 선택' 버튼, V 키, 보기 메뉴, 캔버스 모드 도구이 모두 이 함수를 부른다.
 */
function setPick(on) {
  if (!on) {
    S.stateKey = "normal";
    previewInput?.clear();
    renderTimeline();
  }
  S.pick = on;
  S.hovered = null;
  needDraw = true;
  $("pick").setAttribute("aria-pressed", String(on));
  $("overlay").hidden = !on;
  document.body.classList.toggle("view-mode", !on);
  applyPickCss();
  for (const b of document.querySelectorAll(".mode-bar [data-mode]")) {
    const active = (b.dataset.mode === "pick") === on;
    b.setAttribute("aria-checked", String(active));
    b.tabIndex = active ? 0 : -1;
  }
  const sp = document.querySelector(".mode-bar [data-spacing]");
  if (sp) {
    sp.setAttribute("aria-pressed", String(S.all));
    sp.disabled = !on;
  }
}
// 캔버스 오른쪽 위: 선택 / 보기, 전체 간격
(function modeBar() {
  const bar = document.createElement("div");
  bar.className = "mode-bar";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "캔버스 조작");
  const group = segments(
      "캔버스 모드",
      [
        ["pick", "선택", "pick", "선택 모드 (V)"],
        ["view", "보기", "eye", "보기 모드 (V)"],
      ],
      S.pick ? "pick" : "view", mode => setPick(mode === "pick"), {iconOnly: true});
  const sp = document.createElement("button");
  sp.type = "button";
  sp.className = "ui-icon-button ui-icon-quiet ui-icon-compact";
  sp.dataset.spacing = "1";
  sp.setAttribute("aria-label", "전체 간격 보기");
  sp.setAttribute("aria-pressed", String(S.all));
  sp.setAttribute("data-tip", "전체 간격 보기");
  sp.append(uiIcon("spacing"));
  sp.addEventListener("click", (e) => {
    e.stopPropagation();
    $("all").click();
  });
  bar.append(group, sp);
  for (const ev of ["pointerdown", "wheel", "contextmenu", "click"])
    bar.addEventListener(ev, (e) => e.stopPropagation());
  $("stage").append(bar);
})();
let suppressTimer = null;
function panEnd(e) {
  if (!pan) return;
  if (pan.moved && pan.button === 2) {
    // 끌어서 이동했으면 뒤따르는 우클릭 메뉴는 띄우지 않는다. 손을 뗀 곳이 캔버스 밖(계층·오른쪽 패널 등)이어도 같다.
    suppressMenu = true;
    clearTimeout(suppressTimer);
    suppressTimer = setTimeout(() => { suppressMenu = false; }, 400);
  }
  pan = null;
  document.body.classList.remove("panning");
}
// 창 어디서든(캡처 단계에서 가장 먼저) 끌기 직후의 우클릭 메뉴를 한 번 막는다
addEventListener("contextmenu", (e) => {
  if (!suppressMenu && !pan?.moved) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  suppressMenu = false;
}, true);
/** 오른쪽 클릭(끌지 않음): 그 자리 요소를 고르고 메뉴. target이 없으면 최상위(body) 메뉴 */
function canvasMenu(e, target, fromDoc) {
  e.preventDefault();
  if (suppressMenu) {
    suppressMenu = false;
    return;
  }
  const sr = $("stage").getBoundingClientRect(), p = stagePoint(e, fromDoc);
  if (fromDoc && target === doc?.documentElement) target = doc.elementFromPoint(e.clientX, e.clientY);
  const hit =
      target && target.nodeType === 1 && target !== doc?.documentElement && target !== doc?.body ? target : null;
  if (hit && !selectedElements().includes(hit)) select(hit);
  openMenu(sr.left + p.x, sr.top + p.y, hit || doc?.body);
}
(function setupStage() {
  const st = $("stage");
  st.addEventListener("wheel", (e) => onWheel(e, false), {passive: false});
  st.addEventListener("pointerdown", (e) => {
    if (panStart(e, false))
      st.setPointerCapture(e.pointerId);
    else
      marquee.start(e);
  });
  st.addEventListener("pointermove", (e) => panMove(e, false));
  st.addEventListener("pointerup", panEnd);
  st.addEventListener("pointercancel", panEnd);
  // 캔버스 밖 빈 곳: 왼쪽 클릭 = 선택 해제, 오른쪽 클릭 = 최상위(body) 메뉴
  st.addEventListener("click", (e) => {
    if (e.target === st && S.selected && !spaceDown) {
      setSelection([]);
    }
  });
  // 크기 손잡이 위에서 연 메뉴는 그 요소의 것이다.
  st.addEventListener(
      "contextmenu", (e) => canvasMenu(e, e.target.closest(".ui-resize-handle") ? S.selected : null, false));
})();

// 셸이 기존 탭을 놓아도 되는 시점은 새 편집기의 문서와 캔버스가 모두 준비된 뒤다.
function reportReady(ok) {
  const session = new URLSearchParams(location.search).get("session");
  if (session && window.parent !== window)
    window.parent.postMessage(
        {type: "jbro-studio:document-ready", session, ok}, document.referrer ? new URL(document.referrer).origin : "*");
}
$("frame").addEventListener("load", () => {
  // 다시 불러오기가 앞선 미리보기 로드를 앞지르면 옛 문서의 load가 늦게 온다. 지금 판(S.hash)만 받는다.
  const loaded = new URL($("frame").contentWindow?.location.href ?? "about:blank", location.href).searchParams.get("h");
  if (loaded && loaded !== S.hash) return;
  marquee.cancel();
  treeObserver.disconnect();
  previewInput?.dispose();
  win = $("frame").contentWindow;
  doc = $("frame").contentDocument;
  if (!doc) {
    reportReady(false);
    banner("미리보기 문서에 접근하지 못했어요.");
    return;
  }
  previewInput = createPreviewInput(doc, () => {
    S.stateKey = "normal";
    needDraw = true;
    renderTimeline();
    renderPanel();
  });
  applyTokenSheet(doc, S.tokens?.css);
  applyComponentSheet(doc, S.componentCss);
  applyViewSheet(doc);
  heightWatch?.disconnect();
  // 내용 크기가 바뀌면 선택 상자를 다시 그리고 이름표를 맞춘다
  heightWatch = new win.ResizeObserver(() => {
    sizeCanvas();
    followPage();
  });
  heightWatch.observe(doc.documentElement);
  if (doc.body) heightWatch.observe(doc.body);
  styleEls = [...doc.querySelectorAll("style")];
  S.editable =
      styleEls.length === S.saved.length && styleEls.every((el, i) => norm(el.textContent) === norm(S.saved[i]));
  if (!S.editable)
    banner(
        "이 컴포넌트는 스크립트가 <style>을 더하거나 바꿔서 화면에서 편집할 수 없어요. 고칠 내용을 에이전트에게 말로 요청하세요.");
  S.stateUndo = [];  // 이전 문서에 건 상태 기록은 버린다
  S.isPointerDetached = false;
  S.struct = checkStruct();
  if (S.struct.ok && bodyChanged()) syncLive(S.selPath);  // 초안에서 이어 편집한 구조를 화면에 옮긴다
  applyStyles();
  // 캔버스 입력: 미리보기 안에서도 오른쪽 끌기 = 이동, 오른쪽 클릭 = 메뉴, Ctrl+휠 = 확대·축소(휠은 페이지 스크롤)
  doc.addEventListener("wheel", (e) => onWheel(e, true), {passive: false, capture: true});
  doc.addEventListener("pointerdown", (e) => {
    endNudge();
    if (panStart(e, true)) {
      try {
        doc.documentElement.setPointerCapture(e.pointerId);
      } catch {}
      if (e.button !== 2) e.stopPropagation();
    } else
      marquee.start(e);
  }, true);
  doc.addEventListener("pointermove", (e) => panMove(e, true), true);
  doc.addEventListener("pointerup", panEnd, true);
  doc.addEventListener("pointercancel", panEnd, true);
  doc.addEventListener("auxclick", (e) => {
    if (e.button === 1) e.preventDefault();
  }, true);
  doc.addEventListener("contextmenu", (e) => canvasMenu(e, e.target, true), true);
  doc.addEventListener("mousemove", (e) => {
    if (previewInput?.dispatching || !S.pick || pan) return;
    const t = e.target;
    S.hovered = t && t.nodeType === 1 && t !== doc.documentElement ? t : null;
    doc.documentElement.toggleAttribute(MOVE_ATTR, Boolean(movableAt(e)));
    needDraw = true;
  }, true);
  doc.addEventListener("mouseleave", () => {
    S.hovered = null;
    needDraw = true;
  });
  doc.addEventListener("click", (e) => {
    if (previewInput?.dispatching || !S.pick || spaceDown) return;
    e.preventDefault();
    e.stopPropagation();
    select(e.target, false, e);
  }, true);
  applyPickCss();
  doc.addEventListener("submit", (e) => {
    if (S.pick && !previewInput?.dispatching) e.preventDefault();
  }, true);
  doc.addEventListener("keydown", onKey);
  doc.addEventListener("keyup", nudgeKeyUp);
  win.addEventListener("scroll", () => { needDraw = true; }, {passive: true, capture: true});
  win.addEventListener("scroll", followPage, {passive: true});
  win.addEventListener("resize", () => {
    needDraw = true;
    followPage();
  });
  followPage();
  S.secondary.clear();
  S.selected = S.selPath ? resolvePath(S.selPath) : null;
  if (visiblePanels.has("comments")) review.selectionChanged();
  renderTree();
  renderPanel();
  renderBlocks();
  updateState();
  detectStates();
  treeObserver.observe(doc.body, {subtree: true, childList: true, attributes: true, attributeFilter: ["id", "class"]});
  if (S.file) reportReady(S.editable);
});

const {scheduleStates, detectStates, applyPreviewState, refreshAnim, setPreviewState, renderTimeline} = createTimeline({
  $,
  ID,
  S,
  flash,
  label,
  get doc() {
    return doc
  },
  get previewInput() {
    return previewInput
  },
  get renderPanel() {
    return renderPanel
  },
  get needDraw() {
    return needDraw
  },
  set needDraw(value) {
    needDraw = value
  }
});

// ---------- 구조 편집(유니티 Hierarchy처럼) ----------
// 잘라내기·복사·붙여넣기·자식으로 붙여넣기·복제·삭제·이름 바꾸기(클래스)·만들기·빈 부모 만들기·맨 앞/뒤로.
// model(원문을 읽은 문서)을 고치고 미리보기 body를 model로 바꿔 끼운다. 되돌리기 한 칸 = 구조 변경 한 번.

/** 미리보기와 원문 구조가 같을 때만 구조 편집을 연다(스크립트가 본문을 바꾸면 경로가 어긋난다). */
function checkStruct() {
  if (!S.editable) return {ok: false, reason: "스크립트가 <style>을 바꾸는 컴포넌트라 구조를 편집할 수 없어요."};
  if (!S.bodyRange) return {ok: false, reason: "본문 범위를 확정할 수 없어 구조를 편집할 수 없어요."};
  const fresh = new DOMParser().parseFromString(S.source, "text/html");
  const skeleton = (b) => [...b.querySelectorAll("*")].map((e) => e.tagName).join(",");
  if (skeleton(fresh.body) !== skeleton(doc.body))
    return {
      ok: false,
      reason: "스크립트가 본문 요소를 바꾸는 컴포넌트라 구조 편집(복사·추가·삭제)을 막았어요. CSS 편집은 돼요."
    };
  return {ok: true};
}
const modelAt = (path) => {
  let n = S.model.documentElement;
  for (const i of path || []) {
    n = n?.children[i];
    if (!n) return null;
  }
  return n;
};

/** 미리보기 body를 model로 바꿔 끼우고, path의 요소를 고른다. */
function syncLive(path, secondaryPaths = []) {
  if (!doc?.body || !S.model) return;
  previewInput?.clear();
  doc.body.replaceChildren(...[...S.model.body.childNodes].map((n) => doc.importNode(n, true)));
  for (const el of doc.body.querySelectorAll("[" + S.originAttr + "]"))
    el.removeAttribute(S.originAttr);
  S.stateUndo = [];  // 걸었던 요소는 바꿔 끼워져 사라졌다
  styleEls = [...doc.querySelectorAll("style")];
  styleEls.forEach((s, i) => {
    if (S.styles[i] != null) s.textContent = S.styles[i];
  });
  const next = path ? resolvePath(path) : null;
  S.secondary = new Set(secondaryPaths.map(resolvePath).filter(Boolean));
  S.selected = next && next !== doc.documentElement ? next : null;
  S.selPath = S.selected ? pathOf(S.selected) : null;
  for (let n = S.selected?.parentElement; n && n !== doc.documentElement; n = n.parentElement)
    treeExpansion.set(pathOf(n).join("."), true);
  needDraw = true;
  // 위에서 본문 전체를 교체했으므로 그 변경 기록을 다시 처리하지 않는다.
  treeObserver.takeRecords();
  renderTree();
  applyPreviewState();
  scheduleStates();
}

let flashTimer = null;
function flash(text) {
  clearTimeout(flashTimer);
  setState(text);
  flashTimer = setTimeout(() => updateState(), 2600);
}

/**
 * 구조 변경 한 번. fn()이 { select: model 요소|null, others?: 함께 고를 요소들 }을 돌려주면 기록하고 화면에 옮긴다.
 * false면 취소.
 */
function mutate(kind, fn, detail = {}) {
  if (!S.struct.ok) {
    flash(S.struct.reason);
    return false;
  }
  if (S.editing) commitEditing();
  const pre = structureEntry();
  const styleCount = S.model.querySelectorAll("style").length;
  const res = fn();
  if (!res) return false;
  if (S.model.querySelectorAll("style").length !== styleCount) {  // <style> 수가 바뀌면 CSS 편집이 어긋난다
    S.model.body.innerHTML = pre.dom;
    S.styles = pre.styles;
    flash("<style>이 들어 있는 요소는 복사·삭제할 수 없어요.");
    return false;
  }
  pushUndo(pre);
  S.log.push({at: nowLocal(), kind, ...detail});
  syncLive(res.select ? pathOf(res.select) : null, res.others?.map(pathOf));
  afterChange();
  return true;
}

// 들여쓰기를 지키며 넣고 뺀다
const {
  readClip,
  copySelected,
  paste,
  duplicateSelected,
  editGroup,
  deleteSelected,
  moveSibling,
  wrapInParent,
  CREATE,
  createElement,
  setTextAt,
  startRename
} = createHierarchyCommands({
  $,
  ID,
  S,
  CLIP_KEY,
  applyPreviewState,
  modelAt,
  flash,
  mutate,
  pathOf,
  resolvePath,
  renderTree: () => renderTree(),
  label,
  originTarget,
  get previewInput() {
    return previewInput
  },
  get doc() {
    return doc
  }
});

const hierarchy = createHierarchyTree({
  root: $("tree"),
  S,
  ID,
  CLIP_KEY,
  COMPONENT_ATTR,
  HIDDEN_ATTR,
  treeExpansion,
  label,
  select,
  pathOf,
  resolvePath,
  readClip,
  startRename,
  selectedElements,
  openMenu,
  toggleHidden,
  ...createHierarchyMove({
    S,
    modelAt,
    pathOf,
    mutate,
    flash,
    label,
    selectedElements,
    treeExpansion,
    get doc() {
      return doc;
    }
  }),
  get doc() {
    return doc;
  }
});
const {renderTree, updateTreeEye} = hierarchy;

// ---------- 오른쪽 클릭 메뉴 ----------
let dismissMenu = null;
function closeMenu() {
  dismissMenu?.();
}
function openMenu(x, y, target) {
  closeMenu();
  const isBody = !target || target === doc?.body;
  const clip = readClip();
  const path = isBody ? null : pathOf(target);
  const can = S.struct.ok;
  const nodes = selectedElements();
  const group = nodes.length > 1 && nodes.includes(target);
  const items = group ?
      [
        ["이름 복사", "", () => copyText(nodes.map(label).join("\n"), "선택한 요소 이름을 복사했어요."), false],
        ["복제", "", () => editGroup(nodes, false), nodes.includes(doc.body)],
        ["삭제", "", () => editGroup(nodes, true), nodes.includes(doc.body)],
      ] :
      [
        ["잘라내기", keys.cut, () => copySelected(true), isBody],
        ["복사", keys.copy, () => copySelected(false), isBody],
        ["붙여넣기", keys.paste, () => paste(false), !clip?.html],
        ["자식으로 붙여넣기", keys.pasteChild, () => paste(true), !clip?.html],
        null,
        ["이름 바꾸기", keys.rename, () => startRename(path), isBody],
        ["이름 복사", "", () => copyText(label(target), `복사함: ${label(target)}`), isBody],
        [!isBody && target.hasAttribute(HIDDEN_ATTR) ? "보이기" : "숨기기", "", () => toggleHidden(path), isBody],
        ["복제", keys.duplicate, () => duplicateSelected(), isBody],
        ["삭제", keys.remove, () => deleteSelected(), isBody],
        null,
        ["맨 앞으로", "", () => moveSibling(true), isBody],
        ["맨 뒤로", "", () => moveSibling(false), isBody],
        ["빈 부모 만들기", keys.wrap, () => wrapInParent(), isBody],
        null,
        [
          isBody ? "빈 요소 만들기" : "빈 자식 만들기", isBody ? "" : keys.newChild, () => createElement("empty", path),
          false
        ],
        [isBody ? "텍스트 만들기" : "자식 텍스트 만들기", "", () => createElement("text", path), false],
        [isBody ? "버튼 만들기" : "자식 버튼 만들기", "", () => createElement("button", path), false],
      ];
  const heading = group ?
      el("div", {class: "ctx-heading"}, uiIcon("layers"), el("strong", {text: nodes.length + "개 요소 선택"})) :
      elementMenuHeading(
          {target, label, reason: can ? "" : S.struct.reason, isBody, hasClipboard: Boolean(clip?.html), el, uiIcon});
  const extra = isBody && !group ? [] : [
    {
      label: "코멘트 추가",
      key: keys.comment,
      run() {
        popup.compose(group ? [target, ...nodes.filter(node => node !== target)] : [target]);
      }
    },
    null
  ];
  const entries = [
    ...extra, ...items.map(it => it && {
      label: it[0],
      key: it[1],
      run: it[2],
      disabled: it[3] || (!can && it[0] !== "복사" && it[0] !== "이름 복사")
    })
  ].map(it => it && {...it, className: "ctx-item"});
  dismissMenu = showMenu(entries, {x, y}, {
    label: group ? nodes.length + "개 요소 선택" :
        isBody   ? "계층" :
                   label(target),
    className: "ctx-menu",
    heading,
    icon: uiIcon,
    onClose() {
      dismissMenu = null;
    },
    restoreFocus() {
      const owner =
          target && $("tree").querySelector("[data-path=\"" + pathOf(target).join(".") + "\"] > .tree-row .tree-pick");
      if (owner?.getClientRects().length)
        owner.focus({preventScroll: true});
      else
        $("frame").focus({preventScroll: true});
    }
  });
}

function pathOf(el) {
  const p = [];
  while (el && el.parentElement) {
    p.unshift(Array.prototype.indexOf.call(el.parentElement.children, el));
    el = el.parentElement;
  }
  return p;
}
function resolvePath(p) {
  let el = doc.documentElement;
  for (const i of p) {
    el = el?.children[i];
    if (!el) return null;
  }
  return el;
}

function selectedElements() {
  return [...S.secondary, S.selected].filter(node => node?.isConnected && node.ownerDocument === doc);
}
function selectionPaths() {
  return selectedElements().map(pathOf);
}
function select(el, focusTree = false, event = null) {
  if (!el || el.nodeType !== 1) return;
  if (S.editing) commitEditing();
  const previous = selectedElements();
  let nodes = [el];
  if (focusTree && event?.shiftKey && S.selected) {
    const visible = [...$("tree").querySelectorAll(".tree-item")].map(
        item => resolvePath(item.dataset.path.split(".").map(Number)));
    const start = visible.indexOf(S.selected), end = visible.indexOf(el);
    if (start >= 0 && end >= 0)
      nodes = [...visible.slice(Math.min(start, end), Math.max(start, end) + 1).filter(node => node !== el), el];
  } else if (event?.ctrlKey || event?.metaKey || event?.shiftKey) {
    nodes = previous.includes(el) ? previous.filter(node => node !== el) : [...previous, el];
  }
  setSelection(nodes, {focusNode: focusTree ? el : null});
}
function setSelection(nodes, {record = true, focusNode = null} = {}) {
  if (S.editing) commitEditing();
  const previous = selectedElements();
  if (record && (nodes.length !== previous.length || nodes.some((node, i) => node !== previous[i]))) {
    pushUndo({selectionPaths: previous.map(pathOf)});
    updateState();
  }
  S.selected = nodes.at(-1) || null;
  S.secondary = new Set(nodes.slice(0, -1));
  S.selPath = S.selected ? pathOf(S.selected) : null;
  needDraw = true;
  if (S.stateKey !== "normal") applyPreviewState();
  renderTimeline();
  hierarchy.syncSelection(previous, nodes, focusNode);
  if (focusNode) revealInPage(focusNode);
  if (!focusNode && matchMedia("(max-width: 900px)").matches) showMobilePane("style");
  if (!["rules", "comments", "guidelines", "components"].some(key => visiblePanels.has(key))) showTab("rules");
  renderPanel();
  if (visiblePanels.has("components")) componentPanel.render();
}

/** 나란히 보기 프레임이 같은 비율로 따라 스크롤한다. 스크롤·내용 높이·창 크기가 바뀔 때마다 지금 값으로 다시 잰다 */
function followPage() {
  if (!win || !doc?.documentElement) return;
  const max = doc.documentElement.scrollHeight - win.innerHeight;
  responsive.follow(max > 0 ? win.scrollY / max : 0);
}
/** 계층에서 고른 요소가 페이지 창(캔버스) 밖이면 페이지를 스크롤해 보이게 한다 */
function revealInPage(el) {
  if (!win || !el?.getBoundingClientRect) return;
  const {top, bottom, height} = el.getBoundingClientRect();
  if (!height || (top >= 0 && bottom <= win.innerHeight)) return;
  win.scrollBy(0, height > win.innerHeight || top < 0 ? top : bottom - win.innerHeight);
}

function refreshTree(records) {
  if (records.some(record => record.type === "childList")) {
    if (S.selected && !S.selected.isConnected) {
      S.secondary.clear();
      S.selected = null;
      S.selPath = null;
      needDraw = true;
      renderPanel();
    } else if (S.selected)
      S.selPath = pathOf(S.selected);
    renderTree();
    return;
  }
  hierarchy.refreshLabels(records);
}
// ---------- 박스 모델 오버레이 ----------

/** 고른 요소가 격자면 열·행 트랙(레이아웃 편집 중 보이는 격자 선) */
function gridOverlay() {
  const node = S.selected;
  if (!node?.isConnected || node.ownerDocument !== doc || S.secondary.size) return [];
  const cs = win.getComputedStyle(node);
  if (!/grid/.test(cs.display)) return [];
  const bx = boxOf(node);
  if (!bx) return [];
  const {r, b, p} = bx;
  const origin = {left: r.left + b[3] + p[3], top: r.top + b[0] + p[0]};
  const size = {width: r.width - b[1] - b[3] - p[1] - p[3], height: r.height - b[0] - b[2] - p[0] - p[2]};
  return gridTracks(
      origin, cs.gridTemplateColumns, cs.gridTemplateRows, parseFloat(cs.columnGap) || 0, parseFloat(cs.rowGap) || 0,
      size);
}
function boxOf(el) {
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  const cs = win.getComputedStyle(el);
  const n = (p) => parseFloat(cs.getPropertyValue(p)) || 0;
  const four = (pre, post = "") => ["top", "right", "bottom", "left"].map((s) => n(`${pre}-${s}${post}`));
  return {r, m: four("margin"), b: four("border", "-width"), p: four("padding")};
}
function addBox(frag, cls, x, y, w, h, bw) {
  const d = document.createElement("div");
  d.className = cls;
  d.style.cssText = `left:${x}px;top:${y}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px;border-width:${
      bw ? bw.map((v) => Math.max(0, v) + "px").join(" ") : "0"}`;
  frag.append(d);
  return d;
}
function layers(frag, bx, extra, content = true) {
  const {r, m, b, p} = bx;
  const M = m.map((v) => Math.max(0, v));
  addBox(frag, `ov-m ${extra}`, r.left - M[3], r.top - M[0], r.width + M[1] + M[3], r.height + M[0] + M[2], M);
  addBox(frag, `ov-b ${extra}`, r.left, r.top, r.width, r.height, b);
  addBox(frag, `ov-p ${extra}`, r.left + b[3], r.top + b[0], r.width - b[1] - b[3], r.height - b[0] - b[2], p);
  if (content)
    addBox(
        frag, `ov-c ${extra}`, r.left + b[3] + p[3], r.top + b[0] + p[0], r.width - b[1] - b[3] - p[1] - p[3],
        r.height - b[0] - b[2] - p[0] - p[2]);
}
function label(el) {
  let s = el.tagName.toLowerCase();
  if (el.id) s += "#" + el.id;
  if (el.classList.length) s += "." + [...el.classList].slice(0, 3).join(".");
  return s;
}
let lastKey = "";
/** 하나만 골랐을 때의 크기 손잡이. 끄는 동안에는 숨겨 가장자리와 정렬선이 보이게 한다. */
function currentHandles() {
  const nodes = selectedElements();
  if (nodes.length !== 1 || !S.editable || S.marquee || marquee.dragging() || !canvasReady()) return [];
  const {w: width, h: height} = canvasSize();
  return resizeHandles(nodes[0], {width, height, zoom: S.view.z});
}
function commentMarkers() {
  const {w, h} = canvasSize(), step = 24 / S.view.z, inset = step / 2;
  const markers = [], occupied = new Set();
  for (const {element, ...marker} of review.markerTargets()) {
    const r = element.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= 0 || r.bottom <= 0 || r.left >= w || r.top >= h) continue;
    const left = Math.min(w - inset, Math.max(0, r.left) + inset);
    let x = left, y = Math.min(h - inset, Math.max(inset, r.top - inset));
    const cell = () => Math.round(x / step) + "," + Math.round(y / step);
    while (occupied.has(cell()) && y < h) {
      x += step;
      if (x > w - inset) {
        x = left;
        y += step;
      }
    }
    if (y >= h) continue;
    occupied.add(cell());
    markers.push({...marker, x, y});
  }
  return markers;
}
function draw() {
  if (needDraw && doc) {
    needDraw = false;
    const items = [];
    if (visiblePanels.has("comments"))
      for (const el of review.highlighted())
        items.push([el, "ov-comment"]);
    if (S.all && doc.body)
      for (const el of [...doc.body.querySelectorAll("*")].slice(0, 800))
        items.push([el, "ov-all"]);
    if (S.pick && S.hovered && S.hovered !== S.selected && S.hovered.isConnected)
      items.push([S.hovered, visiblePanels.has("comments") ? "review-hover" : "ov-hover"]);
    for (const node of S.marquee || selectedElements())
      items.push([node, visiblePanels.has("comments") ? "review-selection" : "ov-sel"]);
    const boxes = items.map(([el, cls]) => [el, cls, boxOf(el)]).filter((x) => x[2]);
    const markers = S.pick && visiblePanels.has("comments") ? commentMarkers() : [];
    const handles = currentHandles();
    const tracks = gridOverlay();
    const key = JSON.stringify([markers, handles, S.guides, tracks]) +
        boxes
            .map(
                ([, cls, bx]) => cls +
                    [bx.r.left, bx.r.top, bx.r.width, bx.r.height, ...bx.m, ...bx.b, ...bx.p]
                        .map((v) => Math.round(v * 10))
                        .join(","))
            .join("|");
    if (key !== lastKey) {
      lastKey = key;
      const frag = document.createDocumentFragment();
      for (const [el, cls, bx] of boxes) {
        if (cls === "ov-comment" || cls === "review-selection" || cls === "review-hover") {
          const {left, top, width, height} = bx.r;
          addBox(frag, "ov-b " + cls, left, top, width, height);
          continue;
        }
        layers(frag, bx, cls, cls !== "ov-all");
        if (cls === "ov-sel") {
          const t = addBox(frag, "ov-tag", 0, 0, 0, 0);
          t.style.width = "auto";
          t.style.height = "auto";
          t.textContent = `${label(el)}  ${Math.round(bx.r.width)}×${Math.round(bx.r.height)}`;
          const top = bx.r.top - Math.max(0, bx.m[0]);
          t.style.left = Math.max(0, bx.r.left) + "px";
          t.style.top = (top > 22 ? top - 21 : bx.r.bottom + Math.max(0, bx.m[2]) + 2) + "px";
        }
      }
      for (const {left, top, width, height} of tracks)
        addBox(frag, "ov-track", left, top, width, height);
      for (const {axis, at, from, to} of S.guides) {
        const line = document.createElement("span");
        line.className = "ui-snap-line";
        line.dataset.axis = axis;
        const [left, top] = axis === "x" ? [at, from] : [from, at];
        line.style.cssText = `left:${left}px;top:${top}px;--snap-length:${to - from}px`;
        frag.append(line);
      }
      for (const {handle, x, y} of handles) {
        const grip = document.createElement("span");
        grip.className = "ui-resize-handle";
        grip.dataset.handle = handle;
        grip.style.cssText = `left:${x}px;top:${y}px`;
        frag.append(grip);
      }
      for (const {id, number, x, y, selected} of markers) {
        const mark = document.createElement("span");
        mark.className = "comment-marker" + (selected ? " is-picked" : "");
        Object.assign(mark.dataset, {thread: id, x, y});
        mark.style.left = x + "px";
        mark.style.top = y + "px";
        mark.textContent = number;
        frag.append(mark);
      }
      const legend = document.querySelector(".legend");
      legend.classList.toggle("has-boxes", Boolean(frag.querySelector(".ov-m")));
      legend.classList.toggle("has-content", Boolean(frag.querySelector(".ov-c")));
      $("overlay").replaceChildren(frag);
      popup.position();
    }
  }
  requestAnimationFrame(draw);
}
setInterval(() => { needDraw = true; }, 300);  // 애니메이션·폰트 로딩으로 바뀌는 크기 따라가기
requestAnimationFrame(draw);

const {renderPanel, commitEditing, renderBlocks, matchedRules, applyStyleValue} = createStylePanel({
  $,
  S,
  STATE_PSEUDO,
  nowLocal,
  record,
  afterChange,
  applyStyles,
  modelAt,
  flash,
  mutate,
  setTextAt,
  select,
  boxOf,
  label,
  updateState,
  scheduleDraft,
  showTab,
  selectedElements,
  setPreviewState,
  masters: () => componentMap(),
  openFile: file => openFile(file),
  get elementMove() {
    return elementMove
  },
  get doc() {
    return doc
  },
  get win() {
    return win
  },
  get visiblePanels() {
    return visiblePanels
  },
  get review() {
    return review
  },
  get popup() {
    return popup
  }
});

const writeCss =
    createCssWriter({S, nowLocal, label, pathOf, modelAt, matchedRules, applyStyles, record, afterChange, mutate});
const elementMove = createElementMove({S, label, commitEditing, flash, writeCss});
const elementResize = createElementResize({S, label, commitEditing, flash, writeCss});

// ---------- 탭·도구 ----------

function showMobilePane(which) {
  dock?.syncViewport();
  document.body.dataset.mobilePane = which;
  for (const button of document.querySelectorAll(".mobile-views button"))
    button.setAttribute("aria-pressed", String(button.dataset.view === which));
}
for (const button of document.querySelectorAll(".mobile-views button"))
  button.onclick = () => showMobilePane(button.dataset.view);
let dock;
// 토큰 탭 위쪽: 이 문서의 토큰 밖 값. 바꾸기 한 번이 되돌리기 한 칸.
const hardcodePanel = createHardcodePanel({
  styles: () => S.styles,
  tokens: () => (S.tokens?.list?.length ? {list: S.tokens.list, allow: S.tokens.allow ?? []} : null),
  apply(next, kind, count) {
    record(S.styles);
    S.styles = next;
    S.log.push({at: nowLocal(), kind, count});
    afterChange();
  },
  api
});
// 토큰 탭: 문서 CSS·이미지에서 토큰 후보 뽑기. 프로젝트 문서면 토큰이 하나도 없어도 보인다.
const extractPanel = createExtractPanel({
  styles: () => S.styles,
  tokens: () => (S.tokens?.project ? {list: S.tokens.list ?? [], allow: S.tokens.allow ?? []} : null),
  apply(next, kind, count) {
    record(S.styles);
    S.styles = next;
    S.log.push({at: nowLocal(), kind, count});
    afterChange();
  },
  api,
  refresh: () => refreshTokens()
});
// 토큰 관리 화면: 작업 영역 전체를 덮는다. 닫으면 열었던 버튼으로 포커스를 돌린다.
let tokenViewOpener = null;
const tokenTable = createTokenTable({root: $("token-view"), api, close: () => closeTokenView()});
function openTokenView() {
  tokenViewOpener = document.activeElement;
  $("token-view").hidden = false;
  tokenTable.render().then(() => tokenTable.focus());
}
function closeTokenView() {
  if ($("token-view").hidden) return;
  $("token-view").hidden = true;
  const back = tokenViewOpener?.isConnected && tokenViewOpener !== document.body ? tokenViewOpener : $("tab-tokens");
  back?.focus?.();
}
async function startTokens() {
  const r = await api("/token-edit", {method: "POST", body: JSON.stringify({action: "init"})});
  if (!r.ok) return flash((await r.json().catch(() => ({}))).error ?? "시작 토큰을 만들지 못했어요.");
  await refreshTokens();
}
// 토큰 탭: 칩을 누르면 고른 요소의 맞는 속성에 적는다. 아래 "정리"는 토큰 밖 값·문서 토큰·토큰 뽑기
const tokenPanel = createTokenPanel({
  pane: $("pane-tokens"),
  tokens: () => S.tokens?.list ?? [],
  project: () => Boolean(S.tokens?.project),
  apply: (name, value) => applyStyleValue(name, value),
  selected: () => Boolean(S.selected?.isConnected && S.selected !== doc?.body),
  openTable: openTokenView,
  start: startTokens,
  flash,
  cleanup: [hardcodePanel.root, extractPanel.root]
});
/** 다른 .jwebd(마스터 문서)를 연다. 혼자 뜬 편집기는 브라우저 새 탭, 다른 화면에 들어 있으면 그 화면에 맡긴다. */
function openFile(path) {
  if (window.parent === window) {
    // 팝업 차단을 피하려고 누른 순간에 창을 먼저 연다
    const win = window.open("", "_blank");
    api("/open-file", {method: "POST", body: JSON.stringify({path})})
        .then(async r => {
          const data = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(data.error || `요청 실패(${r.status})`);
          if (win) win.location.href = data.url;
        })
        .catch(error => {
          win?.close();
          flash(error.message);
        });
    return;
  }
  window.parent.postMessage(
      {type: "jbro-studio:file-created", path}, document.referrer ? new URL(document.referrer).origin : "*");
}
/** 변형 × 상태 매트릭스. 스크립트 없이 그리도록 sandbox 프레임에 넣는다. */
function openMatrix(master) {
  const result = matrixHtml(master, componentMap(), {tokens: S.tokens?.css ?? ""});
  const frame = el("iframe", {class: "cp-matrix", sandbox: "", title: `${master.name} 매트릭스`});
  frame.srcdoc = result.html;
  openDialog({
    title: `${master.name} · 변형 ${result.combos}개 × 상태 ${result.states.length}개${result.cut ? " (일부)" : ""}`,
    body: [frame],
    size: "xl"
  });
}
const componentPanel = createComponentPanel({
  pane: $("pane-components"),
  S,
  api,
  mutate,
  modelAt,
  flash,
  masters: () => componentMap(),
  setComponents,
  openFile,
  openMatrix,
  frame: () => $("frame"),
  toModel: live => modelAt(pathOf(live))
});
document.addEventListener("webd-styles-changed", () => {
  if (dock?.visible().includes("components")) componentPanel.render();
});
document.addEventListener("webd-styles-changed", () => {
  if (!dock?.visible().includes("tokens")) return;
  hardcodePanel.render();
  extractPanel.render();
});
// 주소 #<패널>로 그 패널을 열고 시작한다. 계층·캔버스는 늘 보인다.
const START_PANEL = panelKeys.slice(2).includes(location.hash.slice(1)) ? location.hash.slice(1) : null;
showMobilePane(START_PANEL ? "style" : "preview");
let visiblePanels = new Set();
function syncPanels(guideVersion, openGuide = false) {
  const next = new Set(dock.visible());
  const opened = key => next.has(key) && !visiblePanels.has(key);
  const reviewKeys = ["comments", "versions"];
  if (reviewKeys.some(key => next.has(key) !== visiblePanels.has(key)))
    review.show(reviewKeys.filter(key => next.has(key)));
  const loaded = (opened("guidelines") || openGuide) && guides.open(guideVersion);
  if (opened("css")) renderBlocks();
  if (opened("tokens")) {
    tokenPanel.render();
    hardcodePanel.render();
    extractPanel.render();
  }
  if (opened("components")) componentPanel.render();
  visiblePanels = next;
  needDraw = true;
  return loaded;
}
function showTab(which, guideVersion = null) {
  dock.select(which);
  const loaded = syncPanels(guideVersion, which === "guidelines");
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  return loaded;
}
const ui = reviewControls(document.body, "");
const adapter = createHtmlReview(
    {
      baseUrl: () => $("frame").src,
      highlightColor: () => getComputedStyle($("pane-comments")).getPropertyValue("--focus").trim(),
      api,
      selectedElements,
      selected: () => S.selected,
      hash: () => S.hash,
      pathOf,
      label(el) {
        const name = el.getAttribute("aria-label")?.trim();
        if (name) return name;
        if (el.id || el.classList.length) return label(el);
        const parent = el.parentElement?.closest("[id], [class]");
        return parent ? label(parent) + " " + el.localName : el.localName;
      },
      structureChanged: bodyChanged,
      origin(el) {
        return originTarget(modelAt(pathOf(el)));
      },
      resolveOrigin(target) {
        if (!target || !S.model) return null;
        const el = S.model.querySelector("[" + S.originAttr + "=\"" + CSS.escape(S.hash + "|" + target) + "\"]");
        const live = el && resolvePath(pathOf(el));
        return live?.localName === el?.localName && live?.id === el?.id && live?.textContent === el?.textContent ?
            live :
            null;
      },
      setSelection(nodes) {
        setSelection(nodes);
        if (matchMedia("(max-width: 900px)").matches) showMobilePane("preview");
      },
      document: () => doc,
    },
    ui);
const openGuidelines = version => showTab("guidelines", version);
const guides = createGuidelinesPanel({
  pane: $("pane-guidelines"),
  ui,
  adapter,
  go: openGuidelines,
  draftKey: new URLSearchParams(location.search).has("session") ? null : "webd:guide:" + ID,
  onDirty(value) {
    setGuideDirty(value);
  },
  assetUrl: file => "/lib/" + encodeURIComponent(ID) + "/" + file
});
const review = createReviewPanel({
  onWaitingCount(count) {
    const badge = $("comment-waiting-count");
    badge.hidden = count === 0;
    badge.textContent = String(count);
    badge.setAttribute("aria-label", `확인 대기 ${count}개 보기`);
    $("tab-comments").setAttribute("aria-label", count ? `코멘트, 확인 대기 ${count}개` : "코멘트");
  },
  openGuidelines,
  restoreVersion,
  comments: $("pane-comments"),
  versions: $("pane-versions"),
  adapter,
  ui,
  versionsChanged: refreshLibInfo,
  redraw: () => { needDraw = true; },
  message: flash,
  onOpenThread: id => popup.openThread(id)
});
// 캔버스 요소 옆에 뜨는 코멘트 창. 오른쪽 코멘트 패널과 같은 스레드를 보고, AI 답글을 바로 보여 준다.
const popup = createCommentPopup({
  adapter,
  ui,
  host: () => ({frame: $("frame"), stage: $("stage")}),
  message: flash,
  changed() {
    review.refresh();
    needDraw = true;
  }
});
addEventListener("webd:comments", event => {
  popup.live(event.detail);
  review.refresh();
  needDraw = true;
});
/**
 * 사각형 안에 온전히 든 요소 중 가장 바깥 것들(문서 순서). 안에 든 요소의 자손은 따로 넣지 않는다.
 * 눈으로 숨긴 요소와 크기 없는 요소는 건너뛰고, 크기 없는 요소(display:contents 등)는 자식을 본다.
 */
function elementsInRect(rect, rectOf) {
  const hits = [];
  (function walk(parent) {
    for (const el of parent.children) {
      if (el.hasAttribute(HIDDEN_ATTR)) continue;
      const r = rectOf(el);
      if (r.width && r.height && r.left >= rect.left - 0.5 && r.top >= rect.top - 0.5 && r.right <= rect.right + 0.5 &&
          r.bottom <= rect.bottom + 0.5 && win.getComputedStyle(el).visibility !== "hidden")
        hits.push(el);
      else
        walk(el);
    }
  })(doc.body);
  return hits;
}
// 캔버스 끌기: 고른 요소를 누르면 옮기고, 그 밖에서는 사각형 선택. 코멘트 패널에 마커가 보이면 코멘트를, 아니면 요소를 고른다.
const canvasReady = () => S.pick && !spaceDown && !pan;
/** 누른 자리가 고른 요소(또는 그 안)면 옮길 요소들. Shift·Ctrl 끌기는 선택을 더하고 빼는 몫으로 남긴다. */
function movableAt(event) {
  if (combineMode(event) !== "replace" || event.target?.ownerDocument !== doc) return null;
  const nodes = selectedElements().filter(node => node !== doc.body);
  return nodes.some(node => node.contains(event.target)) ? nodes : null;
}
/** 요소를 옮기거나 크기를 바꾸는 끌기. begin은 실제로 끌기 시작할 때 한 번 부른다. */
function elementDragMode(nodes, cursor, begin) {
  let session = null;
  const finish = action => {
    session[action]();
    S.guides = [];
    needDraw = true;
  };
  return {
    outline: false,
    cursor,
    active: () => canvasReady() && nodes.every(node => node.isConnected),
    update(rect, combine, {dx, dy, shift, ctrl}) {
      session ??= begin();
      S.guides = session.update({dx, dy, straight: shift, snapLimit: ctrl ? 0 : SNAP_PX / S.view.z});
      needDraw = true;
    },
    commit: () => finish("commit"),
    cancel: () => finish("cancel")
  };
}
// 방향키 이동: 누르고 있는 동안은 미리보기만 바꾸고, 키를 떼거나 다른 조작을 하면 한 번에 적는다(되돌리기 한 칸).
let nudge = null;
function endNudge() {
  const ended = nudge;
  nudge = null;
  // 누르고 있는 사이 문서를 다시 읽었으면 적을 요소가 없다.
  if (ended) ended.session[ended.nodes.every(node => node.isConnected) ? "commit" : "cancel"]();
  needDraw = true;
}
function nudgeKey(e, typing) {
  const step = ARROWS[e.key];
  // 트리·탭·메뉴에 포커스가 있으면 방향키는 그쪽 몫이다.
  const isOnCanvas = e.target.ownerDocument !== document || document.activeElement === document.body;
  if (!step || typing || !isOnCanvas || e.ctrlKey || e.altKey || e.metaKey || dismissMenu || !canvasReady() ||
      marquee.dragging())
    return false;
  const nodes = selectedElements().filter(node => node !== doc.body);
  if (!nodes.length) return false;
  nudge ??= {nodes, session: withoutPointerStates(() => elementMove.begin(nodes)), dx: 0, dy: 0};
  const distance = e.shiftKey ? NUDGE_FAR_PX : NUDGE_PX;
  nudge.dx += step[0] * distance;
  nudge.dy += step[1] * distance;
  nudge.session.update({dx: nudge.dx, dy: nudge.dy});
  needDraw = true;
  return true;
}
function nudgeKeyUp(e) {
  if (ARROWS[e.key]) endNudge();
}
document.addEventListener("keyup", nudgeKeyUp);
addEventListener("pointerdown", endNudge, true);
addEventListener("blur", endNudge);
function commentMarqueeMode() {
  const original = review.selectedComments();
  const active = () => canvasReady() && visiblePanels.has("comments");
  return {
    className: "comment-marquee",
    active,
    update(rect, combine) {
      const hits = [];
      for (const marker of $("canvas").querySelectorAll(".comment-marker")) {
        const x = Number(marker.dataset.x), y = Number(marker.dataset.y);
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) hits.push(marker.dataset.thread);
      }
      review.selectComments(combineSelection(original, new Set(hits), combine));
    },
    commit() {},
    cancel() {
      review.selectComments(original);
    }
  };
}
function elementMarqueeMode() {
  const original = selectedElements(), rects = new Map();
  const rectOf = el => {
    if (!rects.has(el)) rects.set(el, el.getBoundingClientRect());
    return rects.get(el);
  };
  const frameDoc = doc;
  return {
    className: "element-marquee",
    active: () => canvasReady() && doc === frameDoc,
    update(rect, combine) {
      S.marquee = combineSelection(original, elementsInRect(rect, rectOf), combine);
      needDraw = true;
    },
    commit() {
      const nodes = S.marquee || original;
      S.marquee = null;
      setSelection(nodes.filter(node => node.isConnected));
    },
    cancel() {
      S.marquee = null;
      needDraw = true;
    }
  };
}
const marquee = createCanvasMarquee({
  stage: $("stage"),
  canvas: $("canvas"),
  frame: $("frame"),
  scale: () => S.view.z,
  mode(event) {
    if (!canvasReady() || !doc?.body) return null;
    // 캔버스를 눌렀으면 방향키가 트리·버튼이 아니라 고른 요소로 가게 한다. 쓰던 글은 그대로 둔다.
    if (!editingField(document.activeElement)) document.activeElement?.blur();
    const grip = event.target.closest?.(".ui-resize-handle");
    if (grip) {
      const node = S.selected, {handle} = grip.dataset;
      return elementDragMode(
          [node], getComputedStyle(grip).cursor, () => withoutPointerStates(() => elementResize.begin(node, handle)));
    }
    // 코멘트 마커를 누르면 그 스레드를 요소 옆 창으로 연다. 다른 곳을 누르면 쓰던 글이 없는 창은 닫는다.
    const marker = event.target.closest?.(".comment-marker");
    if (marker) {
      popup.openThread(marker.dataset.thread);
      return null;
    }
    popup.dismissIfIdle();
    const movable = movableAt(event);
    if (movable) return elementDragMode(movable, "move", () => withoutPointerStates(() => elementMove.begin(movable)));
    if (visiblePanels.has("comments") && $("canvas").querySelector(".comment-marker")) return commentMarqueeMode();
    return elementMarqueeMode();
  },
  moveView(dx, dy) {
    S.view.x += dx;
    S.view.y += dy;
    applyView();
  }
});
$("comment-waiting-count").onclick = () => {
  showTab("comments");
  review.showWaiting();
  $("comment-filter").querySelector("[data-filter=\"waiting\"]").focus();
};
window.addEventListener("pagehide", event => {
  if (!event.persisted) {
    review.dispose();
    popup.dispose();
  }
});

$("pick").onclick = () => setPick(!S.pick);
$("all").onclick = () => {
  S.all = !S.all;
  $("all").setAttribute("aria-pressed", String(S.all));
  document.querySelector(".mode-bar [data-spacing]").setAttribute("aria-pressed", String(S.all));
  needDraw = true;
};
$("undo").onclick = undo;
$("redo").onclick = redo;
$("save").onclick = () => save();

// 글자 칸에 포커스가 들어온 때의 값. 그 뒤로 고친 게 없으면 Ctrl+Z는 칸이 아니라 편집기 기록을 되돌린다.
document.addEventListener("focusin", (e) => {
  if (editingField(e.target)) e.target._focusValue = e.target.value;
}, true);

// 계층 빈 곳 오른쪽 클릭: 최상위(body)에 만들기·붙여넣기
$("tree").addEventListener("contextmenu", (e) => {
  if (e.defaultPrevented) return;
  e.preventDefault();
  openMenu(e.clientX, e.clientY, doc?.body);
});

/** 계층 단축키(유니티와 같은 조합). 글자 칸에서 고치는 중이거나 화면 글자를 드래그해 골랐으면 브라우저 기본 동작을 둔다. */
function hierarchyKey(e, typing) {
  if (typing || dismissMenu) return false;
  const textSelected = String(getSelection?.() || "").length > 0 || String(win?.getSelection?.() || "").length > 0;
  if (matchShortcut(e, keys.copy)) {
    if (textSelected) return false;
    copySelected(false);
    return true;
  }
  if (matchShortcut(e, keys.cut)) {
    if (textSelected) return false;
    copySelected(true);
    return true;
  }
  if (matchShortcut(e, keys.paste) || matchShortcut(e, keys.pasteChild)) {
    paste(e.shiftKey);
    return true;
  }
  if (matchShortcut(e, keys.duplicate)) {
    duplicateSelected();
    return true;
  }
  if (matchShortcut(e, keys.wrap)) {
    wrapInParent();
    return true;
  }
  if (matchShortcut(e, keys.comment)) {
    const nodes = selectedElements().filter(node => node !== doc?.body);
    popup.compose(nodes.length ? [S.selected, ...nodes.filter(node => node !== S.selected)].filter(Boolean) : []);
    return true;
  }
  if (matchShortcut(e, keys.newChild)) {
    createElement("empty", S.selected && S.selected !== doc?.body ? S.selPath : null);
    return true;
  }
  if (matchShortcut(e, keys.remove) || matchShortcut(e, "Shift+" + keys.remove)) {
    deleteSelected();
    return true;
  }
  if ((matchShortcut(e, keys.rename) || matchShortcut(e, "Shift+" + keys.rename)) && S.selected &&
      S.selected !== doc?.body) {
    startRename(S.selPath);
    return true;
  }
  return false;
}

function onKey(e) {
  if (document.querySelector("dialog[open]")) return;
  const active = e.target.ownerDocument === document ? document.activeElement : e.target;
  const typing = editingField(active);
  if (nudgeKey(e, typing)) {
    e.preventDefault();
    return;
  }
  if (nudge && e.key !== "Shift") endNudge();
  if (hierarchyKey(e, typing)) {
    e.preventDefault();
    return;
  }
  // 칸 안에서 고치던 글자가 있으면 그 칸의 되돌리기를 쓰고, 없으면 편집기 기록으로 넘긴다.
  // 목록 상자는 고른 값이 바로 편집기에 들어가므로 편집기 기록을, 편집 가능한 영역은 제 되돌리기를 쓴다.
  const fieldHasEdits =
      typing && (active.isContentEditable || (active.tagName !== "SELECT" && active.value !== active._focusValue));
  const historyDir = historyKey(e);
  const saveKey = e.shiftKey ? keys.saveAs : keys.save;
  if (matchShortcut(e, e.altKey ? "Alt+" + saveKey : saveKey)) {
    e.preventDefault();
    if (S.file && e.shiftKey)
      saveAs();
    else
      save();
  } else if (historyDir && !fieldHasEdits) {
    e.preventDefault();
    if (typing) active.blur();
    historyDir === "redo" ? redo() : undo();
  } else if (e.key === "Escape" && !typing && S.selected) {
    setSelection([]);
  }
}
document.addEventListener("keydown", onKey);

// ---------- 메뉴 바 ----------
// 메뉴·단축키·버튼·오른쪽 클릭이 같은 함수를 부른다. 메뉴는 열 때마다 지금 상태(선택·저장 여부·상태 목록)를 다시 읽는다.
const LIB = {
  history: []
};
async function refreshLibInfo() {
  const history = await api("/history").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  LIB.history = history?.versions || [];
}
async function postJson(url, body) {
  const r = await fetch(url, {
    method: "POST",
    headers: {"content-type": "application/json", ...(TOKEN ? {"x-webd-token": TOKEN} : {})},
    body: JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `실패 (${r.status})`);
  return j;
}
const selLive = () => (S.selected && S.selected.isConnected && S.selected !== doc?.body ? S.selected : null);
function copyText(text, msg) {
  return kitCopyText(text, msg, {notify: flash, onFail: () => flash("복사하지 못했어요.")});
}
/** 고른 요소에 걸린 CSS 규칙(켜진 선언만)을 글로 */
function selectedCssText() {
  const t = selLive();
  if (!t) return "";
  const parsed = S.styles.map((x) => parseCss(x));
  return matchedRules(t, parsed)
      .map(
          (m) => `${m.state ? `/* ${m.state} 상태 */\n` : ""}${m.rule.selector} {\n${
              m.rule.decls.filter((d) => !d.disabled).map((d) => `  ${d.name}: ${d.value};`).join("\n")}\n}`)
      .join("\n\n");
}
async function restoreVersion(v) {
  const lost = isDirty() ? "\n저장하지 않은 화면 변경은 사라져요." : "";
  const choice = await ui.modal({
    name: "restore-version",
    title: "이전 버전으로 되돌리기",
    content: ui.node("p", `${v.at} 버전을 새 버전으로 저장해요. 현재 파일은 버전 기록에 남아요.${lost}`),
    choices: [["cancel", "닫기"], ["restore", "버전 복원"]]
  });
  if (!choice) return;
  try {
    await postJson(`/api/${encodeURIComponent(ID)}/restore`, {file: v.file});
    await discardAndReload();
    settingsChanged();
    await refreshLibInfo();
    flash(`${v.at} 버전으로 되돌렸어요.`);
  } catch (e) {
    banner(`되돌리지 못했어요: ${e.message}`);
  }
}
const startOnboarding = createOnboarding({
  revealPanel(key) {
    if (matchMedia("(max-width:900px)").matches) {
      showMobilePane(key === "tree" ? "tree" : key === "canvas" ? "preview" : "style");
    }
    showTab(key);
  },
  report: flash
});
function showHelp() {
  const shortcuts = [
    [keys.save, "저장"],
    [keys.undo, "되돌리기"],
    [keys.redo, "다시 실행"],
    [keys.copy, "요소 복사"],
    [keys.cut, "요소 잘라내기"],
    [keys.paste, "붙여넣기"],
    [keys.pasteChild, "자식으로 붙여넣기"],
    [keys.duplicate, "복제"],
    [keys.remove, "삭제"],
    [keys.rename, "이름 바꾸기"],
    [keys.wrap, "빈 부모 만들기"],
    [keys.comment, "코멘트 추가"],
    [keys.pick, "요소 선택 모드 전환"],
    ["왼쪽 클릭", "요소 선택"],
    ["고른 요소 끌기", "요소 이동"],
    ["이동 중 Shift", "가로·세로로만 이동"],
    ["손잡이 끌기", "크기 조절"],
    ["조절 중 Shift", "비율 유지"],
    ["끄는 중 Ctrl", "정렬선에 붙이지 않기"],
    ["방향키", "1px 이동"],
    ["Shift+방향키", "10px 이동"],
    ["Esc", "선택 해제"],
    ["오른쪽 클릭", "요소 메뉴 열기"],
    ["F10", "메뉴 바로 이동"],
    ["Alt", "메뉴 바로 이동"],
    ["오른쪽 끌기", "캔버스 이동"],
    ["Space+끌기", "캔버스 이동"],
    ["휠", "위아래 이동"],
    ["Shift+휠", "좌우 이동"],
    ["Ctrl+휠", "확대·축소"],
    [keys.zoomIn, "확대"],
    [keys.zoomOut, "축소"],
    [keys.resetZoom, "원본 크기"],
    [keys.fit, "화면에 맞춤"],
    [keys.home, "화면에 맞춤"],
    [keys.fitPhysical, "화면에 맞춤"],
  ];
  showShortcutHelp(shortcuts, uiIcon);
}
const openThemePicker = createThemePicker({server: true});
/** 디자인 시스템 출력(CLI system build와 같은 계산). 저장한 문서·토큰 파일 기준이다. */
async function buildSystem() {
  try {
    const r = await api("/system-build", {method: "POST", body: "{}"});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `요청 실패(${r.status})`);
    flash(systemBuildMessage(data));
  } catch (error) {
    flash(error.message);
  }
}
const {EDITOR_MENUS} = createEditorMenus({
  buildSystem,
  openTokenView,
  toggleChecker,
  $,
  responsive,
  ID,
  S,
  HIDDEN_ATTR,
  journal,
  undo,
  redo,
  fitView,
  zoomTo,
  zoomStep,
  toggleHidden,
  setPick,
  readClip,
  copySelected,
  paste,
  duplicateSelected,
  deleteSelected,
  wrapInParent,
  CREATE,
  createElement,
  startRename,
  label,
  showTab,
  LIB,
  selLive,
  copyText,
  selectedCssText,
  restoreVersion,
  startOnboarding,
  showHelp,
  openThemePicker,
  canSave,
  save,
  get dock() {
    return dock
  },
  get visiblePanels() {
    return visiblePanels
  }
});

if (window.parent !== window) {
  $("menubar").hidden = true;
  document.querySelector(".ui-doc").hidden = true;
  const saveAsItems = () => S.file ? [{label: "다른 이름으로 저장", icon: "save", key: keys.saveAs, run: saveAs}] : [];
  const more = moreMenuButton(
      "WebD 편집 명령", () => [...saveAsItems(), ...EDITOR_MENUS.map(({label, items}) => ({label, sub: items}))]);
  document.querySelector(".appbar").prepend(more);
  // 통합 화면이 메뉴를 맡겠다고 답하면 그 메뉴 바에 합치고 "…" 버튼은 숨긴다(같은 명령이 두 곳에 생기지 않게)
  offerMenus(
      EDITOR_MENUS.map(menu => menu.label !== "파일" ? menu : {
        label: menu.label,
        items: () => [...saveAsItems(), ...(typeof menu.items === "function" ? menu.items() : menu.items)]
      }),
      {onHosted: () => more.hidden = true});
} else if ($("menubar"))
  createMenubar($("menubar"), EDITOR_MENUS, {icon: uiIcon});
document.addEventListener("keydown", (e) => {
  const t = document.activeElement;
  if (editingField(t) || document.querySelector(".mb-menu, .ctx-menu, dialog[open]")) return;
  const mod = e.ctrlKey || e.metaKey;
  if (matchShortcut(e, keys.pick)) {
    e.preventDefault();
    $("pick").click();
  } else if (matchShortcut(e, keys.zoomIn) || matchShortcut(e, "Ctrl++")) {
    e.preventDefault();
    zoomStep(1);
  } else if (matchShortcut(e, keys.zoomOut) || matchShortcut(e, "Ctrl+_")) {
    e.preventDefault();
    zoomStep(-1);
  } else if (matchShortcut(e, keys.resetZoom) || matchShortcut(e, "Shift+" + keys.resetZoom)) {
    e.preventDefault();
    zoomTo(1);
  } else if (!mod && e.shiftKey && (e.code === "Digit1")) {
    e.preventDefault();
    fitView(false);
  } else if (matchShortcut(e, keys.home) || matchShortcut(e, keys.fit)) {
    e.preventDefault();
    fitView(false);
  }
});
initTooltips();
initOverlayScrollbar();
for (const n of document.querySelectorAll("[data-icon]"))
  n.prepend(uiIcon(n.dataset.icon));

dock = createDockWorkspace(document.querySelector(".work"), (key, clicked) => {
  if (clicked && key === "comments") review.exitWaiting();
  showTab(key);
}, syncPanels, dockConfig);

if (!ID)
  banner("열 파일이 없어요. 홈에서 문서를 다시 여세요.");
else {
  // 같은 항목에서 주소의 패널만 바뀌면(통합 화면이 다른 패널로 옮김) 그 패널을 연다.
  addEventListener("hashchange", () => {
    const key = location.hash.slice(1);
    if (panelKeys.slice(2).includes(key)) showTab(key);
  });
  load()
      .then(() => {
        if (!S.source) return reportReady(false);
        if (START_PANEL)
          showTab(START_PANEL);
        else
          syncPanels();
        refreshLibInfo();
      })
      .catch(error => {
        reportReady(false);
        banner("문서를 불러오지 못했어요. " + error.message)
      });
  listen();
}
