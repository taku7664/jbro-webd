import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, rmSync} from "node:fs";
import {cleanups} from "./helpers/cleanup.mjs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {setTimeout as delay} from "node:timers/promises";
import {save} from "../skills/webd-library/features/document/document-store.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {findBrowser, launch, connect} from "./helpers/browser.mjs";

test("도움말 → 가이드에서 실제 조작·수동 단계·하위 강조 설정을 적용한다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const lib = mkdtempSync(join(tmpdir(), "webd-guide-")), file = join(lib, "source.html"), id = "guide";
  const defer = cleanups(t);
  defer(() => rmSync(lib, {recursive: true, force: true}));
  writeFileSync(
      file,
      "<!doctype html><html><head><style>button{padding:12px}</style></head><body><button>예약 확인</button></body></html>");
  save(lib, {file, id, name: "작업실 예약"});
  const server = await startEditor({lib, id});
  defer(() => server.close());
  const browser = await launch(findBrowser());
  defer(() => browser.close());
  const page = await connect(browser.port);
  defer(() => page.close());
  const viewport = width =>
      page.send("Emulation.setDeviceMetricsOverride", {width, height: 800, deviceScaleFactor: 1, mobile: false});
  await viewport(1360);
  await page.send("Page.navigate", {url: server.url});
  async function until(fn, arg) {
    for (let i = 0; i < 160; i++) {
      if (await page.evaluate(fn, arg)) return;
      await delay(50);
    }
    assert.fail(String(fn));
  }
  const at = n => until(n => document.querySelector(".onboarding-progress")?.textContent.startsWith(n + " /"), n);
  async function start() {
    await page.evaluate(() => {
      [...document.querySelectorAll(".mb-top")].find(b => b.textContent === "도움말").click();
      [...document.querySelectorAll(".mb-item")].find(b => b.textContent.trim() === "가이드").click();
    });
    await at(1);
  }
  const action = name => page.evaluate(name => document.querySelector("[data-tour=\"" + name + "\"]").click(), name);
  async function clickVisible(selector) {
    const point = await page.evaluate(s => {
      const el = document.querySelector(s), r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return {x, y, hit: el.contains(document.elementFromPoint(x, y))};
    }, selector);
    assert.ok(point.hit, selector + " 위를 가이드가 가리면 안 됩니다.");
    for (const type of ["mousePressed", "mouseReleased"])
      await page.send(
          "Input.dispatchMouseEvent",
          {type, x: point.x, y: point.y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1});
  }
  await until(() => document.querySelectorAll("#tree .tree-pick").length >= 2);
  async function checkClose(size) {
    const style = await page.evaluate(() => {
      const button = document.querySelector("[data-tour=\"exit\"]"), css = getComputedStyle(button);
      const glyph = button.querySelector("svg").getBoundingClientRect();
      return [
        button.textContent.trim(), button.getAttribute("aria-label"), css.backgroundColor, css.borderTopWidth,
        button.offsetWidth, button.offsetHeight, glyph.width, glyph.height
      ];
    });
    assert.deepEqual(style, ["", "가이드 닫기", "rgba(0, 0, 0, 0)", "0px", size, size, 12, 12]);
  }
  await start();
  await checkClose(24);
  const motion = () => page.evaluate(
      () => document.querySelector(".onboarding")
                .getAnimations()
                .map(a => [a.effect.getTiming().duration, ...a.effect.getKeyframes().map(f => Number(f.opacity))]));
  assert.deepEqual(await motion(), [[140, 0, 1]]);
  await clickVisible("[data-tour=\"exit\"]");
  await until(() => !document.querySelector(".onboarding"));
  await start();
  assert.equal(await page.evaluate(() => document.querySelector("[data-tour=\"next\"]").hidden), true);
  await page.evaluate(() => document.querySelector(".tree-heading").click());
  await delay(30);
  await at(1);
  await clickVisible("#tree [aria-label=\"button\"] .tree-pick");
  await at(2);
  assert.equal(
      await page.evaluate(() => document.querySelector("#tree [aria-label=\"button\"]").getAttribute("aria-selected")),
      "true");
  const outgoing = await page.evaluate(() => {
    document.querySelector("[data-tour=\"back\"]").click();
    const a = document.querySelector(".onboarding").getAnimations().at(-1);
    return [a.effect.getTiming().duration, Number(a.effect.getKeyframes().at(-1).opacity)];
  });
  assert.deepEqual(outgoing, [70, 0]);
  await at(1);
  assert.deepEqual(await motion(), [[100, 0, 1]]);
  await clickVisible("#tree .tree-pick");
  await at(2);
  await action("next");
  await at(3);
  await clickVisible("#comment-new");
  await at(4);
  assert.equal(await page.evaluate(() => document.querySelector("#comment-composer").hidden), false);
  await action("next");
  await until(() => !document.querySelector(".onboarding"));

  await page.send("Emulation.setEmulatedMedia", {features: [{name: "prefers-reduced-motion", value: "reduce"}]});
  await viewport(390);
  await start();
  await checkClose(44);
  assert.deepEqual(await motion(), []);
  assert.equal(await page.evaluate(() => document.body.dataset.mobilePane), "tree");
  await clickVisible("#tree .tree-pick");
  await at(2);
  assert.deepEqual(await motion(), []);
  assert.equal(await page.evaluate(() => document.body.dataset.mobilePane), "style");
  await page.send("Input.dispatchKeyEvent", {type: "keyDown", key: "Escape", code: "Escape"});
  await until(() => !document.querySelector(".onboarding"));
  await viewport(1360);

  // 편집기 화면 안에 넘치는 자손과 별도의 트리거를 두고 실제 마스크 픽셀을 확인한다.
  await page.evaluate(() => {
    const parent = document.createElement("div"), child = document.createElement("input");
    parent.id = "tour-parent";
    child.id = "tour-child";
    parent.style.cssText = "position:fixed;left:80px;top:200px;width:120px;height:60px";
    child.style.cssText = "position:absolute;left:70px;top:10px;width:100px;height:30px";
    parent.append(child);
    document.body.append(parent);
    const steps = [
      {title: "포함", body: "입력하세요.", target: "#tour-parent", trigger: {event: "input", selector: "#tour-child"}},
      {title: "제외", body: "부모만 강조합니다.", target: "#tour-parent", includeChildren: false},
      {title: "변경", body: "입력을 확정하세요.", target: "#tour-child", trigger: {event: "change"}},
      {title: "없음", body: "다음으로 이동합니다.", target: "#missing-control", trigger: {event: "change"}}
    ];
    const fetch = window.fetch.bind(window);
    window.fetch = (url, ...args) =>
        String(url).endsWith("/onboarding.json") ? Promise.resolve(Response.json({steps})) : fetch(url, ...args);
  });
  const alpha = () => page.evaluate(() => {
    const ctx = document.querySelector(".onboarding canvas").getContext("2d");
    return [[90, 210], [165, 225], [228, 225], [260, 225]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3]);
  });
  await start();
  const included = await alpha();
  assert.deepEqual(included.slice(0, 3), [0, 0, 0]);
  assert.ok(included[3] > 0);
  await page.send("Input.insertText", {text: "입력"});
  await at(2);
  assert.deepEqual(await alpha(), [0, included[3], included[3], included[3]]);
  await action("next");
  await at(3);
  await page.send("Input.insertText", {text: "변경"});
  await at(3);
  await page.send("Input.dispatchKeyEvent", {type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9});
  await page.send("Input.dispatchKeyEvent", {type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9});
  await at(4);
  assert.equal(await page.evaluate(() => document.querySelector(".onboarding-missing").hidden), false);
  await action("next");
  await until(() => !document.querySelector(".onboarding"));
});
