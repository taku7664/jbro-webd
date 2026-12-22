// 토큰 탭 칩과 토큰 관리 화면: 칩을 누르면 고른 요소의 맞는 속성에 적고, 관리 화면은 묶음으로 거르고 별칭을 칩으로 보인다.
// 실행: node --test tests/token-view-browser.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";
import {openDocument} from "../skills/webd-library/features/document/document-session.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {connect, findBrowser, launch} from "./helpers/browser.mjs";
import {propertiesFor as propertiesWith} from "../skills/webd-library/ui/style-props.mjs";

const scope = await studioModule("tools/tokens/scope.mjs");
const propertiesFor = token => propertiesWith(token, scope);

const CLI = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));

test("칩 속성 고르기: 타입에 맞는 속성만, 이름이 용도에 맞는 속성이 먼저", () => {
  assert.equal(propertiesFor({type: "dimension", name: "--text-heading"})[0], "font-size");
  assert.equal(propertiesFor({type: "dimension", name: "--gap-tight"})[0], "gap");
  const colors = propertiesFor({type: "color", name: "--color-bg"});
  assert.equal(colors[0], "background-color");
  assert.ok(colors.every(name => /color$/.test(name)));
  assert.deepEqual(propertiesFor({type: "duration", name: "--duration-fast"}), []);
});

test("토큰 탭과 관리 화면", {skip: !findBrowser(), timeout: 120000}, async t => {
  const base = mkdtempSync(join(tmpdir(), "webd-tokview-")), home = join(base, "home");
  t.after(() => rmSync(base, {recursive: true, force: true}));
  const {createProject} = await studioModule("scripts/project.mjs");
  const {root} = createProject(join(base, "Site"), {home});
  const cli = (...args) => {
    const r = spawnSync(
        process.execPath, [CLI, ...args, "--json"], {encoding: "utf8", env: {...process.env, WEBD_HOME: home}});
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout || "{}");
  };
  cli("tokens", "init", root);
  mkdirSync(root, {recursive: true});
  const source = join(base, "home.html");
  writeFileSync(
      source,
      `<!doctype html><html><head><meta charset="utf-8"><style>.hero h1{margin:0;font-size:40px}</style></head>` +
          `<body><section class="hero"><h1>제목</h1></section></body></html>`);
  const docPath = cli("new", source, join(root, "home.jwebd")).path;
  const workspace = await openDocument({source: docPath}, home);
  const server = await startEditor({lib: workspace.lib, id: workspace.id, workspace});
  t.after(() => server.close());
  const browser = await launch(findBrowser());
  t.after(() => browser.close());
  const page = await connect(browser.port);
  t.after(() => page.close());
  await page.send(
      "Emulation.setDeviceMetricsOverride", {width: 1280, height: 800, deviceScaleFactor: 1, mobile: false});
  await page.send("Page.navigate", {url: server.url});
  async function until(fn, arg) {
    for (let i = 0; i < 160; i++) {
      if (await page.evaluate(fn, arg).catch(() => false)) return;
      await delay(50);
    }
    assert.fail("화면 대기 시간 초과 " + fn);
  }
  await until(() => document.querySelector("#tree [role=treeitem]"));
  await page.evaluate(() => document.querySelector("#tab-tokens").click());
  await until(() => document.querySelector(".tk-chip"));
  // 고른 요소가 없으면 알린다
  await page.evaluate(
      () => [...document.querySelectorAll(".tk-chip")].find(b => b.textContent.startsWith("text.heading")).click());
  await until(() => /먼저 고르세요/.test(document.body.textContent));
  // 의미 토큰이 먼저, 원시 값은 접혀 있다
  assert.equal(await page.evaluate(() => document.querySelector(".tk-raw")?.open), false);
  // h1 고르고 칩 → 첫 항목(글자 크기)
  await page.evaluate(
      () => [...document.querySelectorAll("#tree [role=treeitem]")]
                .find(r => r.textContent.trim().startsWith("h1"))
                .querySelector(".tree-pick")
                .click());
  await page.evaluate(
      () => [...document.querySelectorAll(".tk-chip")].find(b => b.textContent.startsWith("text.heading")).click());
  await until(() => document.querySelector(".mb-menu [role^=menuitem]"));
  assert.match(
      await page.evaluate(() => document.querySelector(".mb-menu [role^=menuitem]").textContent), /글자 크기/);
  await page.evaluate(() => document.querySelector(".mb-menu [role^=menuitem]").click());
  await until(
      () => getComputedStyle(document.querySelector("#frame").contentDocument.querySelector("h1")).fontSize === "24px");
  // 관리 화면: 열면 찾기 칸에 포커스, 묶음으로 거르기, 별칭은 칩이고 누르면 입력, 닫으면 탭으로 포커스
  await page.evaluate(() => document.querySelector("#tab-tokens").focus());
  await page.evaluate(() => document.querySelector(".tk-open-table").click());
  await until(() => document.querySelector("#token-view:not([hidden]) .tv-row[data-path]"));
  await until(() => document.activeElement?.getAttribute("aria-label") === "토큰 찾기");
  const side =
      await page.evaluate(() => [...document.querySelectorAll(".tv-side-item")].map(b => b.firstChild.textContent));
  assert.deepEqual(side.slice(0, 2), ["전체", "색"]);
  await page.evaluate(() => document.querySelectorAll(".tv-side-item")[1].click());
  await until(() => document.querySelectorAll(".tv-group").length === 1);
  assert.ok(await page.evaluate(() => document.querySelectorAll(".tv-alias").length) > 0);
  await page.evaluate(() => document.querySelector(".tv-alias").click());
  await until(() => document.activeElement?.matches(".tk-input") && /^\{.+\}$/.test(document.activeElement.value));
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => document.querySelector(".tv-close").click());
  await until(() => document.querySelector("#token-view").hidden);
});
