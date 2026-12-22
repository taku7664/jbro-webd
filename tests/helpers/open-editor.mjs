// 편집 화면을 실제 브라우저로 열고 마우스·키를 CDP로 넣는다. 캔버스·계층·스타일 탭 검사가 함께 쓴다.
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {save} from "../../skills/webd-library/features/document/document-store.mjs";
import {connect, findBrowser, launch} from "./browser.mjs";
import {startEditor} from "../../skills/webd-library/scripts/editor-server.mjs";
import {cleanups} from "./cleanup.mjs";

/** CDP 보조 키 값 */
export const SHIFT = 8, CTRL = 2;

/**
 * @param {object} t 검사 문맥. 끝나면 브라우저·서버·임시 폴더를 치운다
 * @param {{styles: string, body: string, ready: string}} options ready: 미리보기에 이 선택자가 보이면 다 열린 것으로 본다
 */
export async function openEditor(t, {styles, body, ready}) {
  const root = mkdtempSync(join(tmpdir(), "webd-edit-")), defer = cleanups(t);
  defer(() => rmSync(root, {recursive: true, force: true}));
  const lib = join(root, "lib"), file = join(root, "fixture.html"), id = "edit";
  writeFileSync(file, `<html><head><style>${styles}</style></head><body>${body}</body></html>`);
  save(lib, {file, id, name: "편집 검사"});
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
      ready => document.querySelector("#frame")?.contentDocument?.querySelector(ready) &&
          document.querySelector("#tree .tree-item .tree-item"),
      ready);
  await page.send("Page.bringToFront");
  await until(() => document.hasFocus());
  for (let i = 0, last = ""; i < 40; i++) {
    const now = await page.evaluate(() => document.querySelector("#canvas").style.transform);
    if (now === last) break;
    last = now;
    await delay(100);
  }
  const keyCodes = {Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40};
  const keyEvent = (type, name, modifiers = 0) => page.send(
      "Input.dispatchKeyEvent", {type, key: name, code: name, modifiers, windowsVirtualKeyCode: keyCodes[name]});
  const key = async (name, {modifiers = 0, times = 1} = {}) => {
    for (let i = 0; i < times; i++)
      await keyEvent("keyDown", name, modifiers);
    await keyEvent("keyUp", name, modifiers);
    await delay(60);
  };
  // 누른 채 움직일 때 button도 알려야 한다. 빠지면 브라우저가 포인터 잡기(setPointerCapture)를 푼다.
  const mouse = (type, p, buttons, modifiers = 0, extra = {}) => page.send(
      "Input.dispatchMouseEvent", {type, ...p, buttons, button: buttons ? "left" : "none", modifiers, ...extra});
  /** 커서를 캔버스 밖으로 치운다. 요소 위에 두면 그 요소의 :hover 값이 보인다. */
  const leave = async () => {
    await mouse("mouseMoved", {x: 700, y: 10}, 0);
    await delay(60);
  };
  const press = (p, modifiers = 0) => mouse("mousePressed", p, 1, modifiers, {button: "left", clickCount: 1});
  const release = (p, modifiers = 0) => mouse("mouseReleased", p, 0, modifiers, {button: "left", clickCount: 1});
  /** 미리보기 문서에서 요소의 위치(문서 px)와 바깥 창에서의 가운데 점 */
  const locate = selector => page.evaluate(selector => {
    const frame = document.querySelector("#frame"), box = frame.getBoundingClientRect(),
          zoom = box.width / frame.clientWidth;
    const r = frame.contentDocument.querySelector(selector).getBoundingClientRect();
    return {
      x: r.left,
      y: r.top,
      w: r.width,
      h: r.height,
      zoom,
      center: {x: box.left + (r.left + r.width / 2) * zoom, y: box.top + (r.top + r.height / 2) * zoom}
    };
  }, selector);
  const gripAt = handle => page.evaluate(handle => {
    const r = document.querySelector(`.ui-resize-handle[data-handle="${handle}"]`).getBoundingClientRect();
    return {x: r.left + r.width / 2, y: r.top + r.height / 2};
  }, handle);
  /** 손잡이는 화면을 다시 그릴 때 나오므로 기다린다. */
  const gripsAre = expected => until(
      expected => [...document.querySelectorAll(".ui-resize-handle")].map(grip => grip.dataset.handle).sort().join() ===
          expected,
      expected.join());
  /** 호버일 때의 왼쪽 위치. 자동 검사 브라우저는 미리보기 안의 :hover를 켜지 않아 편집기의 상태 표시로 건다. */
  const hoverLeft = selector => page.evaluate(selector => {
    const node = document.querySelector("#frame").contentDocument.querySelector(selector);
    node.setAttribute("data-webd-hover", "");
    const {left} = node.getBoundingClientRect();
    node.removeAttribute("data-webd-hover");
    return left;
  }, selector);
  const pick = async (selector, modifiers = 0) => {
    const {center} = await locate(selector);
    await mouse("mouseMoved", center, 0);
    await press(center, modifiers);
    await release(center, modifiers);
    await delay(60);
  };
  /**
   * 누른 뒤 문서 px로 (dx, dy)만큼 끌고, 떼기 직전의 위치를 돌려준다. drop이 false면 떼지 않는다.
   * 끄는 중에는 정확한 거리를 보려고 Ctrl(정렬선에 붙이지 않기)을 누른다. grip을 주면 그 방향의 크기 손잡이를 끈다.
   */
  const drag = async (selector, dx, dy, {held = CTRL, drop = true, grip = null} = {}) => {
    const {center: middle, zoom} = await locate(selector), center = grip ? await gripAt(grip) : middle;
    const to = {x: center.x + dx * zoom, y: center.y + dy * zoom};
    await mouse("mouseMoved", center, 0);
    await press(center);
    await mouse("mouseMoved", {x: (center.x + to.x) / 2, y: (center.y + to.y) / 2}, 1, held);
    await mouse("mouseMoved", to, 1, held);
    await delay(60);
    const during = await locate(selector);
    if (drop) await release(to, held);
    await delay(80);
    return {during, release: () => release(to)};
  };
  const css = () => page.evaluate(() => {
    const field = document.querySelector("#blocks textarea");
    return field.value;
  });
  const attribute = selector => page.evaluate(
      selector => document.querySelector("#frame").contentDocument.querySelector(selector).getAttribute("style"),
      selector);
  const click = selector => page.evaluate(selector => document.querySelector(selector).click(), selector);
  // 문서를 막 읽었을 때는 첫 클릭이 캔버스가 아니라 바깥 화면에 떨어진다.
  for (let i = 0; i < 50; i++) {
    const {center} = await locate("body");
    await mouse("mouseMoved", {x: center.x + i % 2, y: center.y}, 0);
    if (await page.evaluate(() => document.querySelector("#frame").matches(":hover"))) break;
    await delay(50);
  }
  return {
    page,
    mouse,
    leave,
    press,
    release,
    locate,
    pick,
    drag,
    css,
    attribute,
    click,
    key,
    until,
    gripsAre,
    hoverLeft
  };
}
