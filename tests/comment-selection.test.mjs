import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {save, reviewAction} from "../skills/webd-library/features/document/document-store.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {findBrowser, launch, connect} from "./helpers/browser.mjs";
import {cleanups} from "./helpers/cleanup.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-comment-selection-"));
  cleanups(t)(() => rmSync(root, {recursive: true, force: true}));
  const lib = join(root, "lib"), file = join(root, "fixture.html"), id = "selection";
  writeFileSync(
      file,
      "<html><head><style>button{position:absolute;width:140px;height:80px;left:15%;top:25%}button+button{left:40%}button:last-child{left:70%;top:55%}</style></head><body><button>하나</button><button>둘</button><button>셋</button></body></html>");
  save(lib, {file, id, name: "코멘트 선택"});
  const api = (action, input) => reviewAction(lib, id, "comments", action, input);
  const threads = ["왼쪽 여백", "가운데 여백", "오른쪽 색상"].map(
      (text, i) => api("add", {text, target: "button:" + (i + 1)}).thread);
  return {lib, id, api, threads};
}

test("일괄 닫기는 선택한 버전을 함께 검증하고 다른 스레드를 보존한다", t => {
  const {api, threads: [a, b, c]} = fixture(t);
  api("request", {thread: b.id, text: "재검토"});
  const before = api("list").threads;
  assert.throws(() => api("close-selected", {threads: [a, b]}), {status: 409});
  assert.deepEqual(api("list").threads, before);
  assert.deepEqual(api("close-selected", {threads: [a, c]}), {count: 2});
  assert.deepEqual(api("list", {state: "open"}).threads, before.filter(t => t.id === b.id));
  assert.equal(api("list", {state: "closed"}).threads.length, 2);
});

test(
    "캔버스 선택이 도킹 경계·휠·취소에서 유지되고 필터 범위의 카드만 닫힌다", {skip: !findBrowser(), timeout: 60000},
    async t => {
      const {lib, id, api, threads} = fixture(t);
      const defer = cleanups(t);
      const server = await startEditor({lib, id});
      defer(() => server.close());
      const browser = await launch(findBrowser());
      defer(() => browser.close());
      const page = await connect(browser.port);
      defer(() => page.close());
      await page.send(
          "Emulation.setDeviceMetricsOverride", {width: 1440, height: 900, deviceScaleFactor: 1, mobile: false});
      await page.send("Page.navigate", {url: server.url});
      async function until(fn) {
        for (let i = 0; i < 100; i++) {
          if (await page.evaluate(fn)) return;
          await delay(50);
        }
        assert.fail("화면 대기 시간 초과 " + fn);
      }
      // 기본 배치에서 코멘트는 스타일과 같은 탭 줄에 있다. 코멘트 탭을 열어야 마커가 보인다
      await until(
          () => document.querySelector(".dock-head #tab-comments") &&
              document.querySelector("#frame")?.contentDocument?.body);
      await page.evaluate(() => document.querySelector("#tab-comments").click());
      await until(() => document.querySelectorAll(".comment-marker").length === 3);
      const points = await page.evaluate(() => {
        const pane = document.querySelector("#pane-comments");
        pane.style.maxHeight = "190px";
        pane.scrollTop = 12;
        const center = el => {
          const r = el.getBoundingClientRect();
          return {x: r.x + r.width / 2, y: r.y + r.height / 2};
        };
        const stage = document.querySelector("#stage").getBoundingClientRect();
        return {
          markers: [...document.querySelectorAll(".comment-marker")].map(center).sort((a, b) => a.x - b.x),
          outside: center(pane),
          edge: {x: stage.right - 4, y: stage.top + stage.height / 2}
        };
      });
      const [a, b] = points.markers, from = {x: a.x - 16, y: a.y - 16}, to = {x: b.x + 10, y: b.y + 12};
      const mouse = (type, p, buttons, extra = {}) =>
          page.send("Input.dispatchMouseEvent", {type, ...p, buttons, ...extra});
      const press = p => mouse("mousePressed", p, 1, {button: "left", clickCount: 1});
      const move = p => mouse("mouseMoved", p, 1);
      const release = p => mouse("mouseReleased", p, 0, {button: "left", clickCount: 1});
      const wheel = (p, dy) => mouse("mouseWheel", p, 1, {deltaX: 0, deltaY: dy});
      const view = () => page.evaluate(() => document.querySelector("#canvas").style.transform);
      const selection = () => page.evaluate(
          () => [...document.querySelectorAll(".review-thread.is-picked .review-question")]
                    .map(el => el.textContent)
                    .sort());
      const firstTwo = threads.slice(0, 2).map(t => t.text).sort();
      await press(from);
      await move(to);
      await until(() => document.querySelector("#comment-select-all").indeterminate);
      assert.deepEqual(await selection(), firstTwo);
      const originalView = await view();
      await wheel(to, 20);
      await until(() => document.querySelectorAll(".comment-marker.is-picked").length === 2);
      assert.notEqual(await view(), originalView);
      await move(points.edge);
      const atEdge = await view();
      await delay(120);
      assert.notEqual(await view(), atEdge);
      await move(points.outside);
      const frozen = await view(), pickedOutside = await selection();
      const scrollTop = () => page.evaluate(() => document.querySelector("#pane-comments").scrollTop);
      const scrollBefore = await scrollTop();
      assert.ok(scrollBefore > 0);
      await wheel(points.outside, 100);
      await delay(100);
      assert.equal(await scrollTop(), scrollBefore);
      assert.equal(await view(), frozen);
      assert.deepEqual(await selection(), pickedOutside);
      const frozenRect = await page.evaluate(() => document.querySelector(".comment-marquee").style.cssText);
      await move(to);
      await until(() => !!document.querySelector(".comment-marquee"));
      assert.notEqual(await page.evaluate(() => document.querySelector(".comment-marquee").style.cssText), frozenRect);
      const reentered = await selection();
      await move(points.outside);
      await release(points.outside);
      assert.deepEqual(await selection(), reentered);
      assert.equal(await page.evaluate(() => !!document.querySelector(".canvas-drag-shield")), false);
      await page.evaluate(() => {
        document.querySelector("#pane-comments").style.maxHeight = "";
        document.querySelector(".review-pick input:not(:checked)")?.click();
      });
      const beforeCancel = await selection();
      assert.ok(beforeCancel.length);
      await until(
          () => document.querySelectorAll(".comment-marker.is-picked").length ===
              document.querySelectorAll(".review-thread.is-picked").length);
      await press(from);
      await move({x: from.x + 8, y: from.y + 8});
      await until(() => !!document.querySelector(".comment-marquee"));
      await page.send("Input.dispatchKeyEvent", {type: "keyDown", key: "Escape", code: "Escape"});
      await page.send("Input.dispatchKeyEvent", {type: "keyUp", key: "Escape", code: "Escape"});
      await release(to);
      assert.deepEqual(await selection(), beforeCancel);
      await press(from);
      await move(to);
      await until(() => !!document.querySelector(".comment-marquee"));
      await page.evaluate(() => window.dispatchEvent(new Event("blur")));
      await release(to);
      assert.deepEqual(await selection(), beforeCancel);
      await page.evaluate(() => {
        const search = document.querySelector("#comment-search");
        search.value = "여백";
        search.dispatchEvent(new Event("input"));
        const all = document.querySelector("#comment-select-all");
        if (!all.checked) all.click();
      });
      assert.deepEqual(await selection(), firstTwo);
      await page.evaluate(() => document.querySelector("#comment-close-selected").click());
      await until(
          () => document.querySelectorAll(".review-thread").length === 0 &&
              document.querySelector("#comment-close-selected").disabled);
      assert.deepEqual(api("list", {state: "open"}).threads.map(t => t.id), [threads[2].id]);
      await page.evaluate(() => {
        const search = document.querySelector("#comment-search");
        search.value = "";
        search.dispatchEvent(new Event("input"));
      });
      await until(() => document.querySelectorAll(".comment-marker").length === 1);
      const {blank, mark} = await page.evaluate(() => {
        const stage = document.querySelector("#stage").getBoundingClientRect(),
              r = document.querySelector(".comment-marker").getBoundingClientRect();
        return {blank: {x: stage.left + 35, y: stage.top + 35}, mark: {x: r.right + 3, y: r.bottom + 3}};
      });
      await press(blank);
      await move(mark);
      await release(mark);
      assert.deepEqual(await selection(), [threads[2].text]);
      const zoomBefore = await view();
      await mouse("mouseWheel", mark, 0, {deltaX: 0, deltaY: -80, modifiers: 2});  // 페이지 위 그냥 휠은 페이지 스크롤, Ctrl+휠이 확대
      for (let i = 0; i < 30 && await view() === zoomBefore; i++)
        await delay(30);
      assert.notEqual(await view(), zoomBefore);
    });
