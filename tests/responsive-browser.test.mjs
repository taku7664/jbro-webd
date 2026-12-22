// 고정 뷰포트: 캔버스와 나란히 보기 프레임은 저장 높이의 브라우저 창이고 페이지는 그 안에서 스크롤한다.
// 100vh·우선순위·속성 선택자가 브라우저와 같고, 페이지 위 휠은 스크롤, 나란히 보기는 주 캔버스 스크롤을 따른다.
// 실행: node --test tests/responsive-browser.test.mjs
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

/** 문서 하나로 편집기를 열고 나란히 보기를 켠다 */
async function openPeers(t, html) {
  const base = mkdtempSync(join(tmpdir(), "webd-peers-")), home = join(base, "home");
  // 정리 순서: 화면 → 브라우저 → 편집 서버 → 임시 폴더(서버가 폴더를 보는 중에 지우면 ENOENT)
  const cleanup = [];
  t.after(async () => {
    for (const step of cleanup.reverse())
      await step();
  });
  cleanup.push(() => rmSync(base, {recursive: true, force: true}));
  const {createProject} = await studioModule("scripts/project.mjs");
  const {root} = createProject(join(base, "Site"), {home});
  mkdirSync(root, {recursive: true});
  writeFileSync(join(base, "home.html"), html);
  const made = spawnSync(
      process.execPath, [CLI, "new", join(base, "home.html"), join(root, "home.jwebd"), "--json"],
      {encoding: "utf8", env: {...process.env, WEBD_HOME: home}});
  assert.equal(made.status, 0, made.stderr);
  const workspace = await openDocument({source: JSON.parse(made.stdout).path}, home);
  const server = await startEditor({lib: workspace.lib, id: workspace.id, workspace});
  cleanup.push(() => server.close());
  const browser = await launch(findBrowser());
  cleanup.push(() => browser.close());
  const page = await connect(browser.port);
  cleanup.push(() => page.close());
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
  await page.evaluate(() => document.querySelector(".bp-side").click());
  await until(() => document.querySelectorAll(".peer-frame").length > 0);
  const heights = () =>
      page.evaluate(() => [...document.querySelectorAll(".peer-frame")].map(frame => parseFloat(frame.style.height)));
  return {page, until, heights, port: browser.port};
}

/** 나란히 보기 프레임 셋이 모두 조건을 채우는가(목록이 비거나 모자라면 거짓) */
const allPeers = (peers, check) => peers.length === 3 && peers.every(check);

/** 나란히 보기 프레임(name이 peer-폭) 안에서 재기. sandbox라 따로 떨어진 대상이어서 그 프레임에 직접 붙는다. */
async function peerLayouts(port) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const out = [];
  for (const target of targets.filter(t => t.type === "iframe" && t.webSocketDebuggerUrl)) {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, fail) => {
      ws.addEventListener("open", ok, {once: true});
      ws.addEventListener("error", fail, {once: true});
    });
    const reply = new Promise(ok => ws.addEventListener("message", event => {
      const data = JSON.parse(event.data);
      if (data.id === 1) ok(data.result?.result?.value);
    }));
    ws.send(JSON.stringify({id: 1, method: "Runtime.evaluate", params: {returnByValue: true, expression: MEASURE}}));
    const value = await reply;
    ws.close();
    if (/^peer-\d+$/.test(value?.name ?? "")) out.push(value);
  }
  return out;
}

// 프레임 창 하나를 잰다(주 프레임과 나란히 보기가 같은 함수를 쓴다)
function measure(w) {
  const d = w.document, height = s => d.querySelector(s)?.getBoundingClientRect().height;
  const max = d.documentElement.scrollHeight - w.innerHeight;
  return {
    name: w.name,
    view: w.innerHeight,
    ratio: max > 0 ? Math.round(w.scrollY / max * 100) / 100 : 0,
    heights: [".hero", "footer", "aside", ".a", ".b"].map(height),
    outline: w.getComputedStyle(d.querySelector(".a")).outlineColor,
    lastVisible: (d.querySelector(".b") ?? d.querySelector(".a")).getBoundingClientRect().bottom <= w.innerHeight + 1
  };
}
const MEASURE = `(${measure})(window)`;

const page = body => `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}${body.css}</style>` +
    `</head><body>${body.html}</body></html>`;

test(
    "고정 뷰포트: 100vh·우선순위·속성 선택자는 브라우저와 같고, 휠은 페이지 스크롤, 나란히 보기는 스크롤을 따른다",
    {skip: !findBrowser(), timeout: 120000}, async t => {
      // .a: 시트 !important가 style 속성 100vh를 이긴다(200) · .b: style 속성 !important가 시트를 이긴다(50vh = 360)
      // [style*="100vh"]: style 속성 글로 고르는 규칙도 그대로 맞는다
      const {page: tab, until, heights, port} = await openPeers(
          t, page({
            css: ".hero{height:100vh}.foot{height:100px}.a{height:200px !important}.b{height:10px !important}" +
                "[style*=\"100vh\"]{outline:3px solid rgb(1, 2, 3)}",
            html: `<section class="hero">첫 화면</section><footer class="foot">바닥</footer>` +
                `<aside style="height:10vh">곁</aside><div class="a" style="height:100vh">가</div>` +
                `<div class="b" style="height:50vh !important">나</div>`
          }));
      const expected =
          {view: 720, ratio: 0, heights: [720, 100, 72, 200, 360], outline: "rgb(1, 2, 3)", lastVisible: false};
      // 캔버스와 나란히 보기 프레임 모두 저장 높이(720)의 창
      await until(() => document.querySelectorAll(".peer-frame").length === 3);
      assert.equal(await tab.evaluate(() => document.querySelector("#canvas").style.height), "720px");
      assert.deepEqual(await heights(), [720, 720, 720]);
      const main = () => tab.evaluate((_, read) => read(document.querySelector("#frame").contentWindow), null, measure);
      const {name: _main, ...mainNow} = await main();
      assert.deepEqual(mainNow, expected, "주 캔버스");
      let peers = await peerLayouts(port);
      assert.equal(peers.length, 3, "나란히 보기 프레임마다 잰다");
      for (const {name, ...value} of peers)
        assert.deepEqual(value, expected, `${name}: 주 캔버스와 같다`);
      // 페이지 위 휠은 페이지를 스크롤하고 캔버스는 그대로. 나란히 보기를 켜면 화면 맞춤이 뒤따르므로 캔버스가 멈춘 뒤 잰다
      const view = () => tab.evaluate(() => document.querySelector("#canvas").style.transform);
      let before = await view();
      for (let i = 0; i < 40; i++) {
        await delay(150);
        const now = await view();
        if (now === before) break;
        before = now;
      }
      const at = await tab.evaluate(() => {
        const r = document.querySelector("#frame").getBoundingClientRect();
        return {x: r.left + r.width / 2, y: r.top + r.height / 2};
      });
      assert.equal(
          await tab.evaluate(p => document.elementFromPoint(p.x, p.y)?.id, at), "frame", "휠을 굴릴 곳이 페이지 위");
      const scrolled = () => tab.evaluate(() => document.querySelector("#frame").contentWindow.scrollY > 0);
      await tab.send("Input.dispatchMouseEvent", {type: "mouseMoved", x: at.x, y: at.y});
      await tab.send("Input.dispatchMouseEvent", {type: "mouseWheel", x: at.x, y: at.y, deltaX: 0, deltaY: 600});
      await until(() => document.querySelector("#frame").contentWindow.scrollY > 0);
      assert.ok(await scrolled(), "페이지 위 휠은 페이지를 스크롤한다");
      assert.equal(await view(), before, "페이지 위 휠은 캔버스를 옮기지 않는다");
      // 끝까지 내리면 마지막 칸이 창 안에 보이고, 나란히 보기도 끝까지 따라온다
      await tab.evaluate(() => document.querySelector("#frame").contentWindow.scrollTo(0, 1e6));
      await until(() => {
        const w = document.querySelector("#frame").contentWindow;
        return w.scrollY > 0 && w.scrollY >= w.document.documentElement.scrollHeight - w.innerHeight - 1;
      });
      assert.equal((await main()).lastVisible, true, "주 캔버스 끝");
      const atEnd = async () => allPeers(await peerLayouts(port), p => p.ratio === 1 && p.lastVisible);
      for (let i = 0; i < 40 && !await atEnd(); i++)
        await delay(100);
      assert.ok(await atEnd(), "나란히 보기도 끝까지");
      // 문서를 고쳐 나란히 보기를 다시 읽어도 스크롤 비율을 지킨다(.b 지우기)
      await tab.evaluate(
          () => [...document.querySelectorAll("#tree .tree-pick")]
                    .find(pick => /div\.b/.test(pick.textContent))
                    .click());
      await until(() => /div\.b/.test(document.querySelector("#tree [aria-selected=true]")?.textContent ?? ""));
      await tab.send(
          "Input.dispatchKeyEvent", {type: "keyDown", key: "Delete", code: "Delete", windowsVirtualKeyCode: 46});
      await tab.send(
          "Input.dispatchKeyEvent", {type: "keyUp", key: "Delete", code: "Delete", windowsVirtualKeyCode: 46});
      await until(() => !document.querySelector("#frame").contentDocument.querySelector(".b"));
      const reloaded = async () => allPeers(await peerLayouts(port), p => p.heights[4] == null && p.ratio === 1);
      for (let i = 0; i < 40 && !await reloaded(); i++)
        await delay(100);
      assert.ok(await reloaded(), "다시 읽은 나란히 보기도 끝 위치");
      // 끝에서 내용이 늘면(늦게 읽힌 그림처럼 스크롤 없이 높이만 커짐) 주 캔버스는 더 이상 끝이 아니고, 나란히 보기도 새 비율을 따른다.
      // 복제·삽입은 새 요소로 스크롤하므로 쓰지 않는다
      await tab.evaluate(() => {
        const d = document.querySelector("#frame").contentDocument;
        d.documentElement.style.overflowAnchor = "none";  // 브라우저가 스크롤 위치를 끝에 붙잡지 않게
        d.querySelector(".a").style.paddingBottom = "300px";
      });
      const grown = async () => {
        const ratio = (await main()).ratio;
        return ratio < 1 && allPeers(await peerLayouts(port), p => p.ratio === ratio);
      };
      for (let i = 0; i < 40 && !await grown(); i++)
        await delay(100);
      assert.ok(await grown(), "늘어난 뒤 나란히 보기도 주 캔버스와 같은 비율 " + JSON.stringify([
        (await main()).ratio, (await peerLayouts(port)).map(p => p.ratio)
      ]));
      // 페이지 밖(빈 캔버스) 휠은 캔버스를 옮긴다
      const outside = await tab.evaluate(() => {
        const r = document.querySelector("#stage").getBoundingClientRect();
        return {x: r.left + 12, y: r.bottom - 12};
      });
      await tab.send("Input.dispatchMouseEvent", {type: "mouseMoved", x: outside.x, y: outside.y});
      await tab.send(
          "Input.dispatchMouseEvent", {type: "mouseWheel", x: outside.x, y: outside.y, deltaX: 0, deltaY: 120});
      await until(before => document.querySelector("#canvas").style.transform !== before, before);
      // 계층에서 창 밖 요소를 고르면 페이지가 그 요소까지 스크롤한다
      await tab.evaluate(() => document.querySelector("#frame").contentWindow.scrollTo(0, 0));
      await tab.evaluate(
          () => [...document.querySelectorAll("#tree .tree-pick")]
                    .find(pick => /footer/.test(pick.textContent))
                    .click());
      await until(() => {
        const w = document.querySelector("#frame").contentWindow,
              r = w.document.querySelector("footer").getBoundingClientRect();
        return w.scrollY > 0 && r.top >= 0 && r.bottom <= w.innerHeight;
      });
    });
