// WebD 편집기의 도킹 설정(공용 도킹 /kit/dock-workspace.mjs에 넘긴다).
// 한 항목이 한 탭이다. 기존 패널의 DOM은 제자리에 두고 도킹 시 화면 좌표만 바꾼다.
import {group, split, clamp, removeGroup} from "/kit/dock-layout.mjs";
import {readStored} from "/kit/storage.mjs";

export const panels = {
  tree: {title: "계층", selector: ".tree-panel"},
  canvas: {title: "캔버스", selector: ".stage-wrap"},
  rules: {title: "스타일"},
  css: {title: "CSS"},
  tokens: {title: "토큰"},
  components: {title: "컴포넌트"},
  comments: {title: "코멘트"},
  versions: {title: "버전"},
  guidelines: {title: "지침"},
};
export const panelKeys = Object.keys(panels);

// 기본 배치(웹디자인 도구처럼): 왼쪽 계층·컴포넌트(넣기), 가운데 넓은 캔버스, 오른쪽 스타일 중심 탭 한 묶음.
// 코멘트·CSS·버전·지침은 같은 탭 줄에 두어 쓰지 않을 때 자리를 차지하지 않는다.
export function initialLayout(width, legacy = {}) {
  const left = clamp((legacy.treeW || 216) / width, 0.12, 0.36);
  const right = clamp((legacy.panelW || 320) / (width * (1 - left)), 0.2, 0.65);
  const fresh = !Object.keys(legacy).length;
  const tree = group(fresh ? ["tree", "components"] : ["tree"]), canvas = group(["canvas"]);
  const tools = group(fresh ? ["rules", "tokens", "css", "comments", "versions", "guidelines"] : panelKeys.slice(2));
  const inspector = tools;
  const layout = {
    version: 1,
    root: split("x", left, tree, split("x", 1 - right, canvas, inspector)),
    floats: [],
  };
  for (const [key, node] of [["tree", tree], ["panel", tools], ]) {
    if (!legacy[key + "Float"]) continue;
    const box = legacy[key] || {x: 20, y: 30, w: 320, h: 400};
    removeGroup(layout, node);
    layout.floats.push({node, box: {...box}});
  }
  return layout;
}

function legacy(work) {
  const old = readStored("webd-editor-layout", null) || {};
  for (const key of ["tree", "panel"])
    if (old[key]) old[key] = {...old[key], y: old[key].y - work.getBoundingClientRect().top};
  return old;
}

export const dockConfig = {
  panels,
  initialLayout,
  storageKey: "webd-studio-dock-layout-v2",
  legacy,
  tabStrip: {selector: ".panel-head .tabs", label: "편집 도구"},
  narrow: {fixed: ["tree", "canvas"], tab: "rules"},
  resetTab: "rules",
};
