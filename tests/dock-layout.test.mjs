import test from "node:test";
import assert from "node:assert/strict";
import {
  initialLayout,
  validLayout,
  allGroups,
  movePanel,
  moveGroup,
  fitBox,
} from "../skills/webd-library/editor/dock-layout.mjs";

test("초기 배치: 계층과 캔버스 양옆에 편집 도구와 코멘트를 60:40으로 배치한다", () => {
  const layout = initialLayout(1024);
  const inspector = layout.root.second.second;
  assert.deepEqual(allGroups(layout).map(group => group.tabs), [
    ["tree"], ["canvas"], ["rules", "versions", "guidelines", "export"], ["comments", "css"],
  ]);
  assert.equal(inspector.axis, "y");
  assert.equal(inspector.ratio, .60);
  assert.equal(inspector.first.active, "rules");
  assert.equal(inspector.second.active, "comments");
});

test("도킹: 네 방향 분할 뒤 빈 그룹 정리, 탭 삽입 순서와 전체 패널 보존", () => {
  for (const side of ["top", "bottom", "left", "right"]) {
    const layout = initialLayout(1360);
    const [tree, canvas, tools] = allGroups(layout);
    movePanel(layout, "comments", tree, side);
    assert.equal(allGroups(layout).length, 5);
    assert.equal(layout.root.first.axis, ["left", "right"].includes(side) ? "x" : "y");
    assert.equal(layout.root.first[["left", "top"].includes(side) ? "first" : "second"].active, "comments");
    movePanel(layout, "canvas", tools, "center", "rules");
    assert.deepEqual(tools.tabs.slice(0, 2), ["canvas", "rules"]);
    assert.ok(!allGroups(layout).includes(canvas));
    movePanel(layout, "css", tools, "center", "canvas");
    assert.equal(tools.tabs[0], "css");
    assert.ok(validLayout(JSON.parse(JSON.stringify(layout))));
  }
});

test("도킹: 이전 분리 창 복원, 떠 있는 그룹 내부 분할과 재도킹", () => {
  const box = { x: 30, y: 20, w: 300, h: 400 };
  const layout = initialLayout(1200, { treeFloat: true, tree: box });
  const floating = layout.floats[0];
  assert.deepEqual(floating.box, box);
  movePanel(layout, "canvas", floating.node, "bottom");
  assert.equal(floating.node.axis, "y");
  for (const key of ["tree", "canvas"]) movePanel(layout, key, layout.root, "center");
  assert.equal(layout.floats.length, 0);
  assert.ok(validLayout(layout));
  assert.deepEqual(fitBox(box, 140, 100), { x: 0, y: 0, w: 140, h: 100 });
});

test("도킹: 누락·중복·깨진 비율 거부, 같은 탭에 놓기는 배치 유지", () => {
  const layout = initialLayout(1440),
    before = structuredClone(layout);
  movePanel(layout, "tree", layout.root.first, "left");
  assert.deepEqual(layout, before);
  layout.root.first.tabs.push("css");
  assert.equal(validLayout(layout), false);
  layout.root.first.tabs.pop();
  layout.root.ratio = Infinity;
  assert.equal(validLayout(layout), false);
  assert.equal(validLayout({ version: 1, root: null, floats: [] }), false);
});

test("그룹 도킹: 분할된 플로팅 창의 방향·비율·탭 순서를 보존한다", () => {
  const layout = initialLayout(1400, { treeFloat: true });
  const f = layout.floats[0];
  const target = allGroups(layout).find((g) => g.tabs.includes("rules"));
  movePanel(layout, "css", f.node, "bottom");
  f.node.ratio = 0.37;
  const source = f.node;
  moveGroup(layout, source, "css", target, "right");
  assert.equal(layout.floats.length, 0);
  assert.equal(source.ratio, 0.37);
  assert.deepEqual(source.first.tabs, ["tree"]);
  assert.deepEqual(source.second.tabs, ["css"]);
  moveGroup(layout, source, "css", target, "center", "rules");
  assert.deepEqual(target.tabs.slice(0, 3), ["tree", "css", "rules"]);
  assert.equal(target.active, "css");
  assert.ok(validLayout(layout));
});
