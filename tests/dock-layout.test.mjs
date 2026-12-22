import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {kitDir} from "../skills/webd-library/scripts/studio-link.mjs";

// 편집기 모듈은 브라우저 주소(/kit/…)로 공용 UI를 부르므로, 그 주소만 jbro-studio 폴더의 파일 주소로 바꿔 읽는다.
const kitUrl = pathToFileURL(join(kitDir(), "dock-layout.mjs")).href;
const {validLayout: valid, allGroups, movePanel, moveGroup, fitBox} = await import(kitUrl);
const source =
    readFileSync(new URL("../skills/webd-library/ui/dock-panels.mjs", import.meta.url), "utf8")
        .replace(/"\/kit\/([\w-]+\.mjs)"/g, (_, name) => JSON.stringify(pathToFileURL(join(kitDir(), name)).href));
const {initialLayout, panelKeys} = await import("data:text/javascript," + encodeURIComponent(source));
const validLayout = (layout) => valid(layout, panelKeys);

test("초기 배치: 왼쪽 계층·컴포넌트, 가운데 캔버스, 오른쪽 스타일 중심 탭 한 묶음, 1280에서 캔버스가 55% 이상", () => {
  const layout = initialLayout(1024);
  assert.deepEqual(allGroups(layout).map(group => group.tabs), [
    ["tree", "components"],
    ["canvas"],
    ["rules", "tokens", "css", "comments", "versions", "guidelines"],
  ]);
  assert.equal(layout.root.second.second.active, "rules");
  const wide = initialLayout(1280);
  const canvas = (1 - wide.root.ratio) * wide.root.second.ratio;
  assert.ok(canvas >= .55, `캔버스 비율 ${canvas}`);
});

test("도킹: 네 방향 분할 뒤 빈 그룹 정리, 탭 삽입 순서와 전체 패널 보존", () => {
  for (const side of ["top", "bottom", "left", "right"]) {
    const layout = initialLayout(1360);
    const [tree, canvas, tools] = allGroups(layout);
    movePanel(layout, "comments", tree, side);
    assert.equal(allGroups(layout).length, 4);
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
  const box = {x: 30, y: 20, w: 300, h: 400};
  const layout = initialLayout(1200, {treeFloat: true, tree: box});
  const floating = layout.floats[0];
  assert.deepEqual(floating.box, box);
  movePanel(layout, "canvas", floating.node, "bottom");
  assert.equal(floating.node.axis, "y");
  for (const key of ["tree", "canvas"])
    movePanel(layout, key, layout.root, "center");
  assert.equal(layout.floats.length, 0);
  assert.ok(validLayout(layout));
  assert.deepEqual(fitBox(box, 140, 100), {x: 0, y: 0, w: 140, h: 100});
});

test("도킹: 누락·중복·깨진 비율 거부, 같은 탭에 놓기는 배치 유지", () => {
  const layout = initialLayout(1440), before = structuredClone(layout);
  // 탭이 하나뿐인 그룹에 자기를 놓으면 그대로
  movePanel(layout, "canvas", layout.root.second.first, "left");
  assert.deepEqual(layout, before);
  layout.root.first.tabs.push("css");
  assert.equal(validLayout(layout), false);
  layout.root.first.tabs.pop();
  layout.root.ratio = Infinity;
  assert.equal(validLayout(layout), false);
  assert.equal(validLayout({version: 1, root: null, floats: []}), false);
});

test("그룹 도킹: 분할된 플로팅 창의 방향·비율·탭 순서를 보존한다", () => {
  const layout = initialLayout(1400, {treeFloat: true});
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
