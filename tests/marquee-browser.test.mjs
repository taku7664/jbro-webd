// 캔버스 끌기 선택(요소 마키)과 문서 전체 코멘트를 실제 브라우저 입력(CDP 마우스·키)으로 확인한다.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {save, reviewAction} from "../skills/webd-library/features/document/document-store.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {findBrowser, launch, connect} from "./helpers/browser.mjs";
import {combineSelection, combineMode} from "../skills/webd-library/ui/canvas-marquee.mjs";
import {cleanups} from "./helpers/cleanup.mjs";

const SHIFT = 8, CTRL = 2;

test("끌기 선택 합치기: 그냥 끌기는 바꾸고 Shift는 더하고 Ctrl은 뒤집는다", () => {
  assert.deepEqual(combineSelection(["a", "b"], ["c"], "replace"), ["c"]);
  assert.deepEqual(combineSelection(["a", "b"], ["b", "c"], "add"), ["a", "b", "c"]);
  assert.deepEqual(combineSelection(["a", "b"], ["b", "c"], "toggle"), ["a", "c"]);
  assert.deepEqual(combineSelection(new Set(["a"]), new Set(), "toggle"), ["a"]);
  assert.equal(combineMode({shiftKey: true}), "add");
  assert.equal(combineMode({ctrlKey: true, shiftKey: true}), "toggle");
  assert.equal(combineMode({metaKey: true}), "toggle");
  assert.equal(combineMode({}), "replace");
});

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-marquee-"));
  cleanups(t)(() => rmSync(root, {recursive: true, force: true}));
  const lib = join(root, "lib"), file = join(root, "fixture.html"), id = "marquee";
  writeFileSync(
      file,
      "<html><head><style>body{margin:0;width:600px;height:400px;position:relative;background:#223}" +
          ".card{position:absolute;left:40px;top:40px;width:220px;height:140px;background:#446}.card b{display:block;margin:20px;width:80px;height:30px;background:#88a}" +
          ".btn{position:absolute;width:100px;height:40px}.a{left:320px;top:60px}.b{left:440px;top:60px}.c{left:320px;top:260px}</style></head>" +
          "<body><div class=\"card\"><b class=\"t1\"></b><b class=\"t2\"></b></div><button class=\"btn a\">A</button><button class=\"btn b\">B</button><button class=\"btn c\">C</button></body></html>");
  save(lib, {file, id, name: "끌기 선택"});
  return {lib, id, api: (action, input) => reviewAction(lib, id, "comments", action, input)};
}

async function openFixture(t) {
  const {lib, id, api} = fixture(t);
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
  async function until(fn, arg) {
    for (let i = 0; i < 100; i++) {
      if (await page.evaluate(fn, arg)) return;
      await delay(50);
    }
    assert.fail("화면 대기 시간 초과 " + fn);
  }
  await until(
      () => document.querySelector("#frame")?.contentDocument?.querySelector(".btn.c") &&
          document.querySelectorAll("#tree .tree-item").length >= 6);

  // 비활성 탭은 포커스 이벤트가 생략되고 끌기 도중 blur가 발생할 수 있다.
  await page.send("Page.bringToFront");
  await until(() => document.hasFocus());
  return {page, api, until};
}

test(
    "캔버스에서 끌면 사각형 안 요소를 고르고 Shift·Ctrl·Esc·클릭이 각자 동작하며 문서 전체 코멘트를 남긴다",
    {skip: !findBrowser(), timeout: 90000}, async t => {
      const {page, api, until} = await openFixture(t);
      // 화면 맞춤(fitView)이 끝나 캔버스 위치가 멈출 때까지 기다린다.
      for (let i = 0, last = ""; i < 40; i++) {
        const now = await page.evaluate(
            () => document.querySelector("#canvas").style.transform +
                JSON.stringify(document.querySelector("#frame").getBoundingClientRect()));
        if (now === last) break;
        last = now;
        await delay(100);
      }
      // 미리보기 문서 좌표의 사각형을 바깥 창 좌표 두 점으로 바꾼다.
      const corners = (selectors, pad = 6) => page.evaluate(([list, pad]) => {
        const frame = document.querySelector("#frame"), box = frame.getBoundingClientRect(),
              z = box.width / frame.clientWidth;
        const rects = list.map(s => frame.contentDocument.querySelector(s).getBoundingClientRect());
        const left = Math.min(...rects.map(r => r.left)) - pad, top = Math.min(...rects.map(r => r.top)) - pad;
        const right = Math.max(...rects.map(r => r.right)) + pad, bottom = Math.max(...rects.map(r => r.bottom)) + pad;
        return [{x: box.left + left * z, y: box.top + top * z}, {x: box.left + right * z, y: box.top + bottom * z}];
      }, [selectors, pad]);
      const selected = () => page.evaluate(() => {
        const doc = document.querySelector("#frame").contentDocument;
        return [...document.querySelectorAll("#tree .tree-item[aria-selected=\"true\"]")]
            .map(item => {
              let el = doc.documentElement;
              for (const i of item.dataset.path.split(".").map(Number))
                el = el.children[i];
              return el.className;
            })
            .sort();
      });
      const mouse = (type, p, buttons, modifiers = 0, extra = {}) =>
          page.send("Input.dispatchMouseEvent", {type, ...p, buttons, modifiers, ...extra});
      async function drag(from, to, modifiers = 0) {
        await mouse("mouseMoved", from, 0, modifiers);
        await mouse("mousePressed", from, 1, modifiers, {button: "left", clickCount: 1});
        await mouse("mouseMoved", {x: (from.x + to.x) / 2, y: (from.y + to.y) / 2}, 1, modifiers);
        await mouse("mouseMoved", to, 1, modifiers);
        await delay(60);
        await mouse("mouseReleased", to, 0, modifiers, {button: "left", clickCount: 1});
        await delay(60);
      }

      // 1. 그냥 끌기: 사각형에 온전히 든 두 버튼만
      const [abFrom, abTo] = await corners([".a", ".b"]);
      await drag(abFrom, abTo);
      assert.deepEqual(await selected(), ["btn a", "btn b"]);
      // 2. Shift 끌기: 기존 선택에 더한다
      const [cFrom, cTo] = await corners([".c"]);
      await drag(cFrom, cTo, SHIFT);
      assert.deepEqual(await selected(), ["btn a", "btn b", "btn c"]);
      // 3. Ctrl 끌기: 이미 고른 것은 뺀다
      const [aFrom, aTo] = await corners([".a"]);
      await drag(aFrom, aTo, CTRL);
      assert.deepEqual(await selected(), ["btn b", "btn c"]);
      // 4. 부모가 통째로 들면 부모만, 부모 안쪽만 감싸면 자식들
      const [cardFrom, cardTo] = await corners([".card"]);
      await drag(cardFrom, cardTo);
      assert.deepEqual(await selected(), ["card"]);
      // 고른 요소 안에서 끌면 이동이므로 먼저 선택을 푼다.
      for (const type of ["keyDown", "keyUp"])
        await page.send("Input.dispatchKeyEvent", {type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27});
      await until(() => !document.querySelector("#tree .tree-item[aria-selected=\"true\"]"));
      const [kidsFrom, kidsTo] = await corners([".t1", ".t2"], 4);
      await drag(kidsFrom, kidsTo);
      assert.deepEqual(await selected(), ["t1", "t2"]);
      // 5. 끄는 중 Esc: 원래 선택으로 돌아가고 사각형이 사라진다
      await mouse("mousePressed", abFrom, 1, 0, {button: "left", clickCount: 1});
      await mouse("mouseMoved", abTo, 1);
      await until(() => !!document.querySelector(".element-marquee"));
      // 손을 떼기 전에도 고를 요소가 선택 표시로 미리 보인다(코멘트 패널이 열려 있으면 점선 상자).
      await until(() => document.querySelectorAll("#overlay .review-selection, #overlay .ov-tag").length === 2);
      await page.send(
          "Input.dispatchKeyEvent", {type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27});
      await page.send(
          "Input.dispatchKeyEvent", {type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27});
      await mouse("mouseReleased", abTo, 0, 0, {button: "left", clickCount: 1});
      await delay(60);
      assert.deepEqual(await selected(), ["t1", "t2"]);
      assert.equal(await page.evaluate(() => !!document.querySelector(".element-marquee, .canvas-drag-shield")), false);
      // 6. 끌지 않고 누르면 그 요소 하나를 고른다. 끈 직후의 클릭은 선택을 바꾸지 않는다.
      const [cCenter] = await corners([".c"], -20);
      await mouse("mousePressed", cCenter, 1, 0, {button: "left", clickCount: 1});
      await mouse("mouseReleased", cCenter, 0, 0, {button: "left", clickCount: 1});
      await until(() => document.querySelectorAll("#tree .tree-item[aria-selected=\"true\"]").length === 1);
      assert.deepEqual(await selected(), ["btn c"]);
      // 7. 되돌리기는 끌기 선택 하나를 한 번에 되돌린다
      await page.evaluate(() => document.querySelector("#undo").click());
      await until(() => document.querySelectorAll("#tree .tree-item[aria-selected=\"true\"]").length === 2);
      assert.deepEqual(await selected(), ["t1", "t2"]);

      // 8. 선택을 비우고 코멘트 작성: 대상은 문서 전체
      const blank = await page.evaluate(() => {
        const r = document.querySelector("#stage").getBoundingClientRect();
        return {x: r.left + 8, y: r.bottom - 8};
      });
      await mouse("mousePressed", blank, 1, 0, {button: "left", clickCount: 1});
      await mouse("mouseReleased", blank, 0, 0, {button: "left", clickCount: 1});
      await until(() => !document.querySelector("#tree .tree-item[aria-selected=\"true\"]"));
      // 기본 배치에서 코멘트는 스타일과 같은 탭 줄에 있다. 카드가 보이게 코멘트 탭을 연다
      await page.evaluate(() => document.querySelector("#tab-comments").click());
      await page.evaluate(() => document.querySelector("#comment-new").click());
      await until(() => !document.querySelector("#comment-composer").hidden);
      assert.equal(await page.evaluate(() => document.querySelector("#comment-target").textContent), "문서 전체");
      assert.equal(await page.evaluate(() => document.querySelector("#comment-document").hidden), true);
      await page.evaluate(() => {
        const input = document.querySelector("#comment-text");
        input.value = "전체 톤을 낮춰 주세요";
        input.dispatchEvent(new Event("input"));
      });
      assert.equal(await page.evaluate(() => document.querySelector("#comment-add").disabled), false);
      await page.evaluate(() => document.querySelector("#comment-add").click());
      await until(
          () => [...document.querySelectorAll(".review-thread")].some(card => card.textContent.includes("문서 전체")));
      const [documentThread] = api("list", {scope: "document"}).threads;
      assert.equal(documentThread.text, "전체 톤을 낮춰 주세요");
      // 9. 문서 전체 코멘트 마커는 문서 왼쪽 위에 서고, 코멘트 패널에서 끌면 마커(코멘트)를 고른다
      await until(() => document.querySelectorAll(".comment-marker").length === 1);
      const marker = await page.evaluate(() => {
        const r = document.querySelector(".comment-marker").getBoundingClientRect(),
              f = document.querySelector("#frame").getBoundingClientRect();
        return {x: r.left + r.width / 2, y: r.top + r.height / 2, dx: r.left - f.left, dy: r.top - f.top};
      });
      assert.ok(marker.dx < 30 && marker.dy < 30, JSON.stringify(marker));
      await drag({x: marker.x - 20, y: marker.y - 20}, {x: marker.x + 20, y: marker.y + 20});
      await until(() => document.querySelectorAll(".review-thread.is-picked").length === 1);
      assert.deepEqual(await selected(), []);
      // 10. 요소를 골라도 토글로 문서 전체에 단다
      await mouse("mousePressed", cCenter, 1, 0, {button: "left", clickCount: 1});
      await mouse("mouseReleased", cCenter, 0, 0, {button: "left", clickCount: 1});
      await until(() => document.querySelectorAll("#tree .tree-item[aria-selected=\"true\"]").length === 1);
      await page.evaluate(() => document.querySelector("#comment-new").click());
      await until(
          () => !document.querySelector("#comment-document").hidden &&
              document.querySelector("#comment-target").textContent.includes("btn"));
      await page.evaluate(() => document.querySelector("#comment-document").click());
      assert.equal(
          await page.evaluate(() => document.querySelector("#comment-document").getAttribute("aria-pressed")), "true");
      assert.equal(await page.evaluate(() => document.querySelector("#comment-target").textContent), "문서 전체");
      await page.evaluate(() => {
        const input = document.querySelector("#comment-text");
        input.value = "여백 규칙 통일";
        input.dispatchEvent(new Event("input"));
        document.querySelector("#comment-add").click();
      });
      await until(() => document.querySelectorAll(".review-thread").length === 2);
      assert.deepEqual(
          api("list", {scope: "document"}).threads.map(item => item.text).sort(),
          ["여백 규칙 통일", "전체 톤을 낮춰 주세요"]);
      assert.equal(api("list", {scope: "element"}).threads.length, 0);
    });

test("계층 선택은 행을 유지하고 이름·펼침·원본 경로를 동기화한다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const {page} = await openFixture(t);
  const rows = await page.evaluate(async () => {
    const root = document.querySelector("#tree"), doc = document.querySelector("#frame").contentDocument;
    const find = name => [...root.querySelectorAll(".tree-item")].find(item => item.ariaLabel === name);
    const pick = item => item.querySelector(":scope > .tree-row > .tree-pick");
    const selected = () => [...root.querySelectorAll("[aria-selected=true]")].map(row => row.ariaLabel);
    const card = find("div.card"), a = find("button.btn.a"), b = find("button.btn.b"), c = find("button.btn.c");
    pick(a).click();
    pick(c).dispatchEvent(new MouseEvent("click", {bubbles: true, shiftKey: true}));
    const range = selected();
    pick(b).dispatchEvent(new MouseEvent("click", {bubbles: true, ctrlKey: true}));
    const toggle = selected();
    const stable = a.isConnected && b.isConnected && c.isConnected && document.activeElement === pick(b);
    const focusPath = a.classList.contains("before-focus") && !b.classList.contains("before-focus");
    const toggleCard = card.querySelector(".tree-toggle"), child = find("b.t1");
    toggleCard.click();
    const detached = !child.isConnected;
    toggleCard.click();
    const reused = child.isConnected && child === find("b.t1");
    doc.querySelector(".card").id = "container";
    await Promise.resolve();
    const renamed = card.isConnected && pick(card).textContent === "div#container.card" &&
        card.querySelector(".tree-toggle").ariaLabel.includes("#container") &&
        card.querySelector(".tree-eye").ariaLabel.includes("#container");
    card.querySelector(".tree-toggle").click();
    doc.querySelector(".t2").click();
    const reveal = selected();
    const first = doc.querySelector(".btn.a");
    first.before(doc.createElement("template"));
    await Promise.resolve();
    const moved = find("button.btn.a");
    let node = doc.documentElement;
    for (const index of moved.dataset.path.split("."))
      node = node.children[Number(index)];
    const path = node === first;
    first.remove();
    await Promise.resolve();
    return {stable, range, toggle, focusPath, detached, reused, renamed, reveal, path, removed: !find("button.btn.a")};
  });
  assert.deepEqual(rows, {
    stable: true,
    range: ["button.btn.a", "button.btn.b", "button.btn.c"],
    toggle: ["button.btn.a", "button.btn.c"],
    focusPath: true,
    detached: true,
    reused: true,
    renamed: true,
    reveal: ["b.t2"],
    path: true,
    removed: true
  });
});
