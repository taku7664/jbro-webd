// 레이아웃에는 DOM 대신 패널 키, 분할 비율, 떠 있는 영역의 좌표만 저장한다.
import { panelKeys } from "./studio-panels.mjs";
const group = (tabs) => ({ tabs, active: tabs[0] });
const split = (axis, ratio, first, second) => ({ axis, ratio, first, second });
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function initialLayout(width, legacy = {}) {
  const left = clamp((legacy.treeW || 216) / width, 0.12, 0.36);
  const right = clamp((legacy.panelW || 368) / (width * (1 - left)), 0.2, 0.65);
  const tree = group(["tree"]),
    canvas = group(["canvas"]),
    tools = group(panelKeys.slice(2));
  const inspector = !Object.keys(legacy).length
    ? split("y", .60, group(["rules", "versions", "guidelines", "export"]), group(["comments", "css"]))
    : tools;
  const layout = {
    version: 1,
    root: split("x", left, tree, split("x", 1 - right, canvas, inspector)),
    floats: [],
  };
  for (const [key, node] of [
    ["tree", tree],
    ["panel", tools],
  ]) {
    if (!legacy[key + "Float"]) continue;
    const box = legacy[key] || { x: 20, y: 30, w: 320, h: 400 };
    removeGroup(layout, node);
    layout.floats.push({ node, box: { ...box } });
  }
  return layout;
}

export function groups(node) {
  return !node ? [] : node.tabs ? [node] : [...groups(node.first), ...groups(node.second)];
}
export function allGroups(layout) {
  return [...groups(layout.root), ...layout.floats.flatMap((f) => groups(f.node))];
}

export function validLayout(layout) {
  if (layout?.version !== 1 || !Array.isArray(layout.floats)) return false;
  const seen = new Set();
  function valid(n) {
    if (!n || typeof n !== "object") return false;
    if (Array.isArray(n.tabs))
      return (
        n.tabs.includes(n.active) &&
        n.tabs.every((key) => {
          if (!panelKeys.includes(key) || seen.has(key)) return false;
          seen.add(key);
          return true;
        })
      );
    return (
      ["x", "y"].includes(n.axis) &&
      n.ratio > 0 &&
      n.ratio < 1 &&
      Number.isFinite(n.ratio) &&
      valid(n.first) &&
      valid(n.second)
    );
  }
  return (
    (layout.root === null || valid(layout.root)) &&
    layout.floats.every(
      (f) =>
        f?.box &&
        ["x", "y", "w", "h"].every((k) => Number.isFinite(f.box[k])) &&
        f.box.w > 0 &&
        f.box.h > 0 &&
        valid(f.node),
    ) &&
    seen.size === panelKeys.length
  );
}

function replace(layout, old, next) {
  function visit(n) {
    if (n === old) return next;
    if (!n || n.tabs) return n;
    n.first = visit(n.first);
    n.second = visit(n.second);
    return n.first && n.second ? n : n.first || n.second;
  }
  layout.root = visit(layout.root);
  for (const f of layout.floats) f.node = visit(f.node);
  layout.floats = layout.floats.filter((f) => f.node);
}
function removeGroup(layout, node) {
  replace(layout, node, null);
}

export const workspaceEdge = Symbol("workspace edge");

function attachAtEdge(layout, node, side) {
  if (!layout.root) { layout.root = node; return; }
  const first = side === "top" || side === "left";
  layout.root = split(side === "left" || side === "right" ? "x" : "y",
    first ? 0.25 : 0.75, first ? node : layout.root, first ? layout.root : node);
}

export function movePanel(layout, key, destination, side = "center", before = null, box = null) {
  const from = allGroups(layout).find((g) => g.tabs.includes(key));
  if (!from || (from === destination && (before === key || (side !== "center" && from.tabs.length === 1))))
    return;
  const index = from.tabs.indexOf(key);
  from.tabs.splice(index, 1);
  if (from.active === key) from.active = from.tabs[Math.min(index, from.tabs.length - 1)];
  if (!from.tabs.length && from !== destination) removeGroup(layout, from);
  if (destination && side === "center") {
    const at = destination.tabs.indexOf(before);
    destination.tabs.splice(at < 0 ? destination.tabs.length : at, 0, key);
    destination.active = key;
    return;
  }
  const node = group([key]);
  if (destination === workspaceEdge) { attachAtEdge(layout, node, side); return; }
  if (!destination) {
    if (box) layout.floats.push({ node, box });
    else layout.root = node;
    return;
  }
  const first = side === "left" || side === "top";
  replace(
    layout,
    destination,
    split(
      side === "left" || side === "right" ? "x" : "y",
      0.5,
      first ? node : destination,
      first ? destination : node,
    ),
  );
}

// 분할된 창은 가장자리에 놓을 때 트리를 보존하고, 탭 줄에 합칠 때만 탭 순서로 펼친다.
export function moveGroup(layout, source, active, destination, side, before, box) {
  const leaves = groups(source);
  if (leaves.includes(destination)) return;
  const keys = leaves.flatMap((g) => g.tabs);
  if (!keys.includes(active)) return;
  removeGroup(layout, source);
  if (destination === workspaceEdge) { attachAtEdge(layout, source, side); return; }
  if (!destination) {
    if (box) layout.floats.push({ node: source, box });
    else layout.root = source;
  } else if (side === "center") {
    const index = destination.tabs.indexOf(before);
    destination.tabs.splice(index < 0 ? destination.tabs.length : index, 0, ...keys);
    destination.active = active;
  } else {
    const first = side === "left" || side === "top";
    replace(
      layout,
      destination,
      split(
        side === "left" || side === "right" ? "x" : "y",
        0.5,
        first ? source : destination,
        first ? destination : source,
      ),
    );
  }
}

export function fitBox(box, w, h) {
  const width = clamp(box.w, Math.min(180, w), w),
    height = clamp(box.h, Math.min(110, h), h);
  return { x: clamp(box.x, 0, w - width), y: clamp(box.y, 0, h - height), w: width, h: height };
}
