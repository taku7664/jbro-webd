// 삽입 탭: 컴포넌트·블록 미리보기 카드를 캔버스로 끌어 놓으면 놓은 자리에 들어가고, Esc는 멈추고, 찾기는 거른다.
// 마스터 문서는 캔버스 이름표와 계층에 마스터 표시가 붙는다. 실행: node --test tests/insert-panel-browser.test.mjs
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

const CLI = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
const page = body =>
    `<!doctype html><html><head><meta charset="utf-8"><style>.btn{padding:8px}.card{padding:8px}</style>` +
    `</head><body>${body}</body></html>`;

test("삽입 탭 카드 끌어 놓기·찾기, 마스터 표시", {skip: !findBrowser(), timeout: 150000}, async t => {
  const base = mkdtempSync(join(tmpdir(), "webd-insert-")), home = join(base, "home");
  // 정리 순서: 탭 → 브라우저 → 서버 → 폴더(서버가 폴더를 읽는 중에 지우지 않게)
  const cleanup = [];
  t.after(async () => {
    for (const step of cleanup.reverse())
      await step();
    rmSync(base, {recursive: true, force: true});
  });
  const {createProject} = await studioModule("scripts/project.mjs");
  const {root} = createProject(join(base, "Site"), {home});
  mkdirSync(root, {recursive: true});
  const cli = (...args) => {
    const r = spawnSync(
        process.execPath, [CLI, ...args, "--json"], {encoding: "utf8", env: {...process.env, WEBD_HOME: home}});
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout || "{}");
  };
  writeFileSync(
      join(base, "button.html"),
      page(`<button class="btn" data-webd-master="button"><span data-webd-slot="label">버튼</span></button>`));
  const master = cli("new", join(base, "button.html"), join(root, "button.jwebd")).path;
  writeFileSync(
      join(base, "home.html"),
      page(
          `<section class="hero"><h1>제목</h1><p>설명</p></section>` +
          `<section class="plans"><div class="card"><h3>Free</h3><p>0원</p></div></section>`));
  const home1 = cli("new", join(base, "home.html"), join(root, "home.jwebd")).path;
  const browser = await launch(findBrowser());
  cleanup.push(() => browser.close());
  const tab = await connect(browser.port);
  cleanup.push(() => tab.close());
  await tab.send("Emulation.setDeviceMetricsOverride", {width: 1280, height: 800, deviceScaleFactor: 1, mobile: false});
  async function open(source) {
    const workspace = await openDocument({source}, home);
    const server = await startEditor({lib: workspace.lib, id: workspace.id, workspace});
    cleanup.unshift(() => server.close());
    await tab.send("Page.navigate", {url: server.url});
    await until(() => document.querySelector("#tree [role=treeitem]"));
  }
  async function until(fn, arg) {
    for (let i = 0; i < 160; i++) {
      if (await tab.evaluate(fn, arg).catch(() => false)) return;
      await delay(50);
    }
    assert.fail("화면 대기 시간 초과 " + fn);
  }
  const mouse = (type, [x, y]) => tab.send(
      "Input.dispatchMouseEvent",
      {type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "mouse"});
  async function drag(from, to, cancel = false) {
    await tab.send(
        "Input.dispatchMouseEvent", {type: "mouseMoved", x: from[0], y: from[1], buttons: 0, pointerType: "mouse"});
    await mouse("mousePressed", from);
    for (let i = 1; i <= 8; i++)
      await mouse("mouseMoved", [from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8]);
    if (cancel) {
      await tab.send(
          "Input.dispatchKeyEvent", {type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27});
      await tab.send(
          "Input.dispatchKeyEvent", {type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27});
    }
    await mouse("mouseReleased", to);
    await delay(300);
  }
  const cardAt = name => tab.evaluate(name => {
    const main = document.querySelector(`.ins-card[data-name="${name}"] .ins-main`);
    main.scrollIntoView({block: "center"});
    const r = main.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + 20];
  }, name);
  // 프레임 안 요소의 위쪽(0.2)·아래쪽(0.8) 화면 좌표
  const frameAt = (sel, part) => tab.evaluate(([sel, part]) => {
    const f = document.querySelector("#frame"), r = f.getBoundingClientRect(), z = r.width / f.offsetWidth;
    const b = f.contentDocument.querySelector(sel).getBoundingClientRect();
    return [r.left + (b.left + 4) * z, r.top + (b.top + b.height * part) * z];
  }, [sel, part]);
  const order = () =>
      tab.evaluate(() => [...document.querySelector("#frame").contentDocument.body.children].map(e => e.className));

  // 마스터 문서(편집 전에 본다: 고친 뒤 다른 문서로 가면 저장 확인 창이 뜬다)
  await open(master);
  await until(() => /button · /.test(document.querySelector("#canvas-label").textContent));
  assert.ok(await tab.evaluate(() => document.querySelector("#canvas-label").classList.contains("is-master")));
  assert.match(
      await tab.evaluate(
          () => document.querySelector("#tree .is-master").closest("[role=treeitem]").getAttribute("aria-label")),
      /마스터 button/);

  await open(home1);
  await tab.evaluate(() => document.querySelector("#tab-components").click());
  await until(() => document.querySelectorAll(".ins-card iframe").length > 1);
  // 탭을 열면 무대 폭이 바뀌어 캔버스가 다시 맞춰진다. 자리가 멈출 때까지 기다린다.
  for (let last = "", i = 0; i < 40; i++) {
    await delay(150);
    const now = await tab.evaluate(() => JSON.stringify(document.querySelector("#frame").getBoundingClientRect()));
    if (now === last) break;
    last = now;
  }
  assert.deepEqual(
      await tab.evaluate(
          () => [...document.querySelectorAll(".ins-card")].slice(0, 2).map(
              e => e.dataset.kind + ":" + e.dataset.name)),
      ["component:button", "block:머리글"]);
  // 블록을 hero 아래쪽 절반에 → hero 뒤
  await drag(await cardAt("요금표"), await frameAt(".hero", 0.8));
  await until(() => document.querySelector("#frame").contentDocument.body.children.length === 3);
  assert.deepEqual(await order(), ["hero", "sb-pricing", "plans"]);
  // Esc로 멈추면 바뀌지 않는다
  await drag(await cardAt("요금표"), await frameAt(".hero", 0.2), true);
  await delay(500);
  assert.deepEqual(await order(), ["hero", "sb-pricing", "plans"]);
  // 컴포넌트를 hero 문단 위쪽 절반에 → 문단 앞, 인스턴스로
  await drag(await cardAt("button"), await frameAt(".hero p", 0.2));
  await until(() => Boolean(document.querySelector("#frame").contentDocument.querySelector("[data-webd-component]")));
  assert.deepEqual(
      await tab.evaluate(
          () => [...document.querySelector("#frame").contentDocument.querySelector(".hero").children].map(
              e => e.dataset.webdComponent ?? e.tagName.toLowerCase())),
      ["h1", "button", "p"]);
  assert.match(
      await tab.evaluate(
          () => document.querySelector("#tree .tree-comp").closest("[role=treeitem]").getAttribute("aria-label")),
      /컴포넌트 button/);
  // 누르기만 하면 고른 요소(방금 넣은 인스턴스) 뒤에 넣는다
  await tab.evaluate(() => document.querySelector(".ins-card[data-name=\"button\"] .ins-main").click());
  await until(
      () => document.querySelector("#frame").contentDocument.querySelectorAll("[data-webd-component]").length === 2);
  // 찾기
  await tab.evaluate(() => {
    const input = document.querySelector(".cp-search input");
    input.value = "후기";
    input.dispatchEvent(new Event("input"));
  });
  await until(() => [...document.querySelectorAll(".ins-card")].map(e => e.dataset.name).join() === "후기");
});
