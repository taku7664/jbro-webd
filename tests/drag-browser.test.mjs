import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {setTimeout as delay} from "node:timers/promises";
import {cleanups} from "./helpers/cleanup.mjs";
import {save} from "../skills/webd-library/features/document/document-store.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {findBrowser, launch, connect} from "./helpers/browser.mjs";

test("프레임 줄은 시작 포인터만 따라 훑고 방향키로 한 칸씩 옮긴다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const lib = mkdtempSync(join(tmpdir(), "webd-drag-")), file = join(lib, "source.html"), id = "animation";
  const defer = cleanups(t);
  defer(() => rmSync(lib, {recursive: true, force: true}));
  writeFileSync(
      file,
      "<!doctype html><html><head><style>button{padding:12px;animation:fade 1s infinite}@keyframes fade{to{opacity:.5}}</style></head><body><button>예약 확인</button></body></html>");
  save(lib, {file, id, name: "작업실 예약"});
  const server = await startEditor({lib, id});
  defer(() => server.close());
  const browser = await launch(findBrowser());
  defer(() => browser.close());
  const page = await connect(browser.port);
  defer(() => page.close());
  const controller = new AbortController();
  const cancelled = page.once("Page.loadEventFired", 20000, controller.signal);
  controller.abort();
  await assert.rejects(cancelled, {name: "AbortError"});
  const viewport = width =>
      page.send("Emulation.setDeviceMetricsOverride", {width, height: 800, deviceScaleFactor: 1, mobile: false});
  await viewport(1360);
  await page.send("Page.navigate", {url: server.url});
  async function until(fn, arg, attempts = 160) {
    for (let i = 0; i < attempts; i++) {
      if (await page.evaluate(fn, arg)) return;
      await delay(50);
    }
    assert.fail(String(fn));
  }

  const mouse = (type, point) => page.send(
      "Input.dispatchMouseEvent",
      {type, ...point, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1});
  async function drag(selector, delta, activeClass) {
    const point = await page.evaluate(selector => {
      const el = document.querySelector(selector);
      const rect = el.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      return {x, y, hit: el.contains(document.elementFromPoint(x, y))};
    }, selector);
    assert.ok(point.hit, selector);
    const {x, y} = point;
    await mouse("mousePressed", {x, y});
    try {
      await until(cls => document.body.classList.contains(cls), activeClass);
      await page.evaluate(selector => {
        const el = document.querySelector(selector);
        el.dispatchEvent(new PointerEvent("pointerup", {bubbles: true, pointerId: 9876}));
      }, selector);
      assert.ok(await page.evaluate(cls => document.body.classList.contains(cls), activeClass));
      await mouse("mouseMoved", {x: x + delta / 2, y});
      await page.evaluate(
          () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
      await mouse("mouseMoved", {x: x + delta, y});
    } finally {
      await mouse("mouseReleased", {x: x + delta, y});
    }
    await until(cls => !document.body.classList.contains(cls), activeClass);
  }

  await until(() => document.querySelectorAll(".tl-frame").length > 4);
  await drag(".tl-frame", 40, "tl-scrubbing");
  assert.ok(await page.evaluate(
      () => document.activeElement.matches(".tl-frame[aria-current=\"true\"]") &&
          Number(document.activeElement.dataset.i) > 0));
  const current = () =>
      page.evaluate(() => Number(document.querySelector(".tl-frame[aria-current=\"true\"]").dataset.i));
  const frame = await current();
  await page.send("Input.dispatchKeyEvent", {type: "keyDown", key: "ArrowLeft", code: "ArrowLeft"});
  await page.send("Input.dispatchKeyEvent", {type: "keyUp", key: "ArrowLeft", code: "ArrowLeft"});
  assert.equal(await current(), frame - 1);
});
