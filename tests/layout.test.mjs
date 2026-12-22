// 레이아웃 편집과 섹션 블록: 배치 읽기·선언, 격자 트랙, 블록 넣기(CSS는 없는 것만), CLI blocks.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {gridTracks, layoutOf, modeDecls} from "../skills/webd-library/ui/layout-model.mjs";
import {BLOCKS, blockById, insertBlock} from "../skills/webd-library/ui/section-blocks.mjs";

test("배치: 계산된 스타일을 없음·가로·세로·격자로 읽고, 바꿀 때 적을 선언을 낸다", () => {
  const cs = over => ({
    display: "block",
    flexDirection: "row",
    gridTemplateColumns: "none",
    columnGap: "normal",
    alignItems: "normal",
    justifyContent: "normal",
    flexWrap: "nowrap",
    ...over
  });
  assert.equal(layoutOf(cs()).mode, "none");
  assert.deepEqual(
      layoutOf(cs({display: "flex", flexDirection: "column", columnGap: "16px", alignItems: "center"})),
      {mode: "column", gap: "16px", align: "center", justify: "flex-start", wrap: false, columns: 0});
  assert.equal(layoutOf(cs({display: "grid", gridTemplateColumns: "100px 200px repeat(2, 10px)"})).columns, 3);
  assert.deepEqual(modeDecls("row"), [["display", "flex"], ["flex-direction", "row"]]);
  assert.deepEqual(modeDecls("grid", 3), [["display", "grid"], ["grid-template-columns", "repeat(3, minmax(0, 1fr))"]]);
  assert.deepEqual(modeDecls("none"), [["display", "block"]]);
});

test("격자 트랙: 열은 간격만큼 띄워 왼쪽부터, 행은 위부터", () => {
  const tracks = gridTracks({left: 10, top: 20}, "100px 50px", "30px", 8, 4, {width: 158, height: 30});
  assert.deepEqual(tracks, [
    {left: 10, top: 20, width: 100, height: 30}, {left: 118, top: 20, width: 50, height: 30},
    {left: 10, top: 20, width: 158, height: 30}
  ]);
});

test("블록 넣기: 본문 끝에 넣고 CSS는 마지막 문서 <style>에 없는 것만 더한다", () => {
  assert.equal(new Set(BLOCKS.map(b => b.id)).size, BLOCKS.length);
  for (const block of BLOCKS)
    assert.match(block.html, /^<(section|header|footer) class="sb-/, block.id);
  const page =
      "<!doctype html><html><head><style data-webd-tokens>@layer webd-tokens{}</style><style>.a{}</style></head><body><p>a</p></body></html>";
  const once = insertBlock(page, blockById("hero"));
  assert.match(once, /<p>a<\/p><section class="sb-hero">[\s\S]*<\/section>\n<\/body>/);
  assert.match(once, /<style data-webd-tokens>@layer webd-tokens\{\}<\/style>/, "토큰 블록은 그대로");
  const twice = insertBlock(once, blockById("cta"));
  assert.equal(twice.match(/\.sb-button \{/g).length, 1, "두 블록이 함께 쓰는 버튼 규칙은 한 번만");
  assert.match(insertBlock("<body></body>", blockById("faq")), /^<style>\n\.sb-faq/);
});

test("blocks CLI: 목록·HTML·문서에 넣기(새 버전)", async t => {
  const dir = mkdtempSync(join(tmpdir(), "webd-blocks-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const env = {...process.env, WEBD_HOME: join(dir, "home")};
  const cli = (args, code = 0) => {
    const r = spawnSync(
        process.execPath, [fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url)), ...args, "--json"],
        {encoding: "utf8", env, windowsHide: true});
    assert.equal(r.status, code, r.stderr);
    return JSON.parse(code ? r.stderr : r.stdout);
  };
  assert.ok(cli(["blocks", "list"]).blocks.some(b => b.id === "pricing"));
  assert.match(cli(["blocks", "html", "pricing"]).css, /\.sb-plans/);
  writeFileSync(
      join(dir, "a.html"), "<!doctype html><html><head><style>p{}</style></head><body><p>a</p></body></html>");
  const path = cli(["new", join(dir, "a.html"), join(dir, "a.jwebd")]).path;
  assert.equal(cli(["blocks", "add", path, "pricing", "--dry-run"]).changed, true);
  assert.doesNotMatch(cli(["html", path]).html, /sb-pricing/, "--dry-run은 저장하지 않는다");
  cli(["blocks", "add", path, "pricing"]);
  assert.match(cli(["html", path]).html, /<section class="sb-pricing">/);
  cli(["blocks", "add", path, "nope"], 3);
});
