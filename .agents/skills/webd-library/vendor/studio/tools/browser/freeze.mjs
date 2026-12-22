// freeze.mjs — 스크립트가 화면을 만드는 HTML을, 처음 그려진 모습 그대로의 정적 HTML로 굳힌다.
// 헤드리스 Chrome·Edge로 열어 스크립트를 멈춘 뒤 화면을 찍고 문서를 옮겨 적는다. 옮겨 적은 문서를 다시 그려
// 픽셀을 비교한다. 네트워크는 막는다(외부 글꼴·그림은 두 화면 모두 빠진 채로 비교한다).
// 눌러서 바뀌는 동작은 남지 않는다. CSS 애니메이션·:hover는 스타일이므로 그대로 남는다.
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

import {decodePng} from "../image/png.mjs";
import {connect, findBrowser, launch} from "./browser.mjs";

const LOAD_MS = 15000;
const READY_MS = 20000;
const MAX_SIDE = 8192;
const PIXEL_THRESHOLD = 24;
// Node의 WebSocket은 4 MB가 넘는 메시지를 받으면 연결을 끊는다. 글자와 화면을 그보다 작게 나눠 받는다.
const TEXT_CHUNK = 500_000;
const SHOT_BYTES = 2_500_000;
/** 이 비율까지는 같은 화면으로 본다(글자 가장자리의 미세한 차이). */
export const FREEZE_TOLERANCE = 0.001;

const fail = (message, code) => Object.assign(new Error(message), {code});

// ---------- 아래 함수는 페이지 안에서 돈다. 바깥 변수를 쓰지 않는다 ----------

/** 글꼴을 기다리고 아래까지 훑어(보일 때 나타나는 요소) 맨 위로 돌아온 뒤, 문서가 잠잠해지면 스크립트 타이머를 멈춘다. */
async function settlePage() {
  const frame = () => new Promise(done => requestAnimationFrame(done));
  await Promise.race([document.fonts.ready, new Promise(done => setTimeout(done, 3000))]);
  const step = Math.max(200, innerHeight);
  for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 8192); y += step) {
    scrollTo({top: y, behavior: "instant"});
    await frame();
    await frame();
  }
  scrollTo({top: 0, behavior: "instant"});
  // 숫자가 올라가는 식의 처음 연출이 끝나기를 기다린다. 계속 바뀌는 문서는 3초에서 멈춘다
  await new Promise(done => {
    let quiet = setTimeout(done, 400);
    const limit = setTimeout(done, 3000);
    new MutationObserver((_, observer) => {
      clearTimeout(quiet);
      quiet = setTimeout(() => {
        clearTimeout(limit);
        observer.disconnect();
        done();
      }, 400);
    }).observe(document, {subtree: true, childList: true, attributes: true, characterData: true});
  });
  const last = setTimeout(() => {}, 0);
  for (let id = 0; id <= last; id++) {
    clearTimeout(id);
    clearInterval(id);
  }
  const lastFrame = requestAnimationFrame(() => {});
  for (let id = 0; id <= lastFrame; id++)
    cancelAnimationFrame(id);
  // 스크립트가 건 전환은 끝난 모습으로, CSS 애니메이션은 0초로 맞춘다(굳힌 문서도 0초에서 비교한다)
  for (const animation of document.getAnimations()) {
    try {
      if (animation instanceof CSSTransition)
        animation.finish();
      else {
        animation.pause();
        animation.currentTime = 0;
      }
    } catch { /* 끝이 없는 애니메이션은 멈추기만 한다 */
    }
  }
  await frame();
  await frame();
  const root = document.documentElement, body = document.body;
  return {height: Math.ceil(Math.max(root.scrollHeight, body?.scrollHeight ?? 0))};
}

/** 지금 문서를 스크립트 없는 HTML로 옮겨 적는다. 옮길 수 없는 것이 있으면 {error} */
async function serializePage() {
  const blocked = document.querySelector("iframe,frame,embed,object");
  if (blocked) return {error: `<${blocked.tagName.toLowerCase()}>가 있습니다`};
  if ([...document.querySelectorAll("*")].some(element => element.shadowRoot)) return {error: "섀도 DOM을 씁니다"};
  const toDataUrl = async url => {
    const blob = await (await fetch(url)).blob();
    return new Promise((done, failed) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.onerror = () => failed(reader.error);
      reader.readAsDataURL(blob);
    });
  };
  for (const image of document.querySelectorAll("img[src^=\"blob:\"]"))
    image.setAttribute("src", await toDataUrl(image.src));
  for (const canvas of document.querySelectorAll("canvas")) {
    const box = getComputedStyle(canvas), image = document.createElement("img");
    for (const {name, value} of [...canvas.attributes])
      if (name !== "width" && name !== "height") image.setAttribute(name, value);
    try {
      image.src = canvas.toDataURL("image/png");
    } catch {
      return {error: "캔버스 그림을 읽을 수 없습니다"};
    }
    image.alt = canvas.getAttribute("aria-label") ?? "";
    // canvas 선택자로 준 크기와 자리가 사라지지 않게 계산된 값을 적는다
    for (const key
             of ["display", "position", "inset", "width", "height", "margin", "opacity", "z-index", "transform",
                 "pointer-events", "border-radius", "mix-blend-mode", "image-rendering", "filter", "background",
                 "vertical-align", "flex", "grid-area", "align-self", "justify-self", "box-shadow", "object-fit"])
      image.style.setProperty(key, box.getPropertyValue(key));
    if (box.objectFit === "fill") image.style.objectFit = "fill";
    canvas.replaceWith(image);
  }
  for (const field of document.querySelectorAll("input,textarea,option")) {
    if (field.tagName === "TEXTAREA")
      field.textContent = field.value;
    else if (field.tagName === "OPTION")
      field.toggleAttribute("selected", field.selected);
    else if (field.type === "checkbox" || field.type === "radio")
      field.toggleAttribute("checked", field.checked);
    else if (field.type !== "file" && field.type !== "password")
      field.setAttribute("value", field.value);
  }
  // insertRule·adoptedStyleSheets로 넣은 규칙은 문서 글자에 없다. 규칙 수가 다르면 지금 규칙으로 다시 적는다
  const text = sheet => [...sheet.cssRules].map(rule => rule.cssText).join("\n");
  for (const style of document.querySelectorAll("style")) {
    if (!style.sheet) continue;
    const written = new CSSStyleSheet();
    written.replaceSync(style.textContent);
    if (written.cssRules.length !== style.sheet.cssRules.length) style.textContent = text(style.sheet);
  }
  for (const sheet of document.adoptedStyleSheets) {
    const style = document.createElement("style");
    style.textContent = text(sheet);
    document.head.append(style);
  }
  for (const element of document.querySelectorAll("script,noscript"))
    element.remove();
  for (const element of document.querySelectorAll("*"))
    for (const {name, value} of [...element.attributes]) {
      if (/^on/i.test(name)) element.removeAttribute(name);
      if (/^\s*javascript\s*:/i.test(value)) element.setAttribute(name, "#");
    }
  const doctype = document.doctype ? "<!doctype html>\n" : "";
  globalThis.frozenHtml = doctype + document.documentElement.outerHTML + "\n";
  return {length: globalThis.frozenHtml.length};
}

function readPart({from, to}) {
  return globalThis.frozenHtml.slice(from, to);
}

// ---------- 브라우저 ----------

async function openPage(cdp, file, width, height) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: false});
  const loaded = cdp.once("Page.loadEventFired", LOAD_MS);
  loaded.catch(() => {});  // 이동이 먼저 실패하면 이 기다림은 버려진다
  const moved = await cdp.send("Page.navigate", {url: pathToFileURL(file).href});
  if (moved.errorText) throw fail(`문서를 열지 못했습니다: ${moved.errorText}`, 2);
  await loaded;
  return run(cdp, settlePage);
}

async function run(cdp, fn, arg = null) {
  const result = await cdp.send(
      "Runtime.evaluate",
      {expression: `(${fn})(${JSON.stringify(arg)})`, awaitPromise: true, returnByValue: true, timeout: READY_MS});
  if (!result.exceptionDetails) return result.result.value;
  const {exception, text} = result.exceptionDetails;
  throw fail(`문서를 읽지 못했습니다: ${(exception?.description ?? text).split("\n")[0]}`, 2);
}

async function serialize(cdp) {
  const {error, length} = await run(cdp, serializePage);
  if (error) throw fail(`정적 HTML로 옮길 수 없습니다: ${error}`, 2);
  let html = "";
  for (let from = 0; from < length; from += TEXT_CHUNK)
    html += await run(cdp, readPart, {from, to: from + TEXT_CHUNK});
  return html;
}

/** 문서 전체를 가로 띠로 나눠 찍는다. @returns {Promise<Buffer[]>} 위에서부터의 PNG */
async function shoot(cdp, width, height) {
  const step = Math.max(1, Math.floor(SHOT_BYTES / (width * 4)));
  const strips = [];
  for (let y = 0; y < height; y += step) {
    const shot = await cdp.send("Page.captureScreenshot", {
      format: "png",
      clip: {x: 0, y, width, height: Math.min(step, height - y), scale: 1},
      fromSurface: true,
      captureBeyondViewport: true
    });
    strips.push(Buffer.from(shot.data, "base64"));
  }
  return strips;
}

/**
 * 두 화면(같은 자리를 나눠 찍은 PNG 목록)에서 색이나 투명도가 눈에 띄게 다른 픽셀의 비율. 크기가 다르면 1.
 * @param {Buffer[]} before @param {Buffer[]} after
 * @returns {number} 0~1
 */
export function differRatio(before, after) {
  if (before.length !== after.length) return 1;
  let differ = 0, total = 0;
  for (const [index, strip] of before.entries()) {
    if (!strip.equals(after[index])) {
      const a = decodePng(strip), b = decodePng(after[index]);
      if (a.width !== b.width || a.height !== b.height) return 1;
      for (let i = 0; i < a.data.length; i += 4)
        if ([0, 1, 2, 3].some(channel => Math.abs(a.data[i + channel] - b.data[i + channel]) > PIXEL_THRESHOLD))
          differ++;
    }
    total += strip.readUInt32BE(16) * strip.readUInt32BE(20);  // PNG 머리의 폭과 높이
  }
  return total ? differ / total : 1;
}

async function openSession() {
  const executable = findBrowser();
  if (!executable) throw fail("Edge·Chrome을 찾지 못했습니다. JBRO_BROWSER에 경로를 넣으세요.", 2);
  const browser = await launch(executable, {args: ["--force-color-profile=srgb", "--disable-lcd-text"]});
  let cdp = null;
  const close = async () => {
    cdp?.close();
    await browser.close().catch(() => {});  // 이미 죽은 브라우저
  };
  try {
    cdp = await connect(browser.port);
    await cdp.send("Page.enable");
    // Network 알림에는 문서의 data URL이 통째로 실려 4 MB를 넘을 수 있다. 외부 주소만 잡는 Fetch로 막는다
    cdp.on("Fetch.requestPaused", ({requestId}) => {
      cdp.send("Fetch.failRequest", {requestId, errorReason: "BlockedByClient"}).catch(() => {});  // 이미 떠난 문서
    });
    await cdp.send("Fetch.enable", {patterns: [{urlPattern: "http://*"}, {urlPattern: "https://*"}]});
    return {cdp, close};
  } catch (error) {
    await close();
    throw error;
  }
}

/**
 * 여러 문서를 브라우저 하나로 차례로 굳힌다. 브라우저는 첫 문서에서 열고, 쓰고 나면 close()로 닫는다.
 * @returns {{freeze: (html: string, size?: {width?: number, height?: number}) => Promise<{html: string,
 *   ratio: number, before: Buffer[], after: Buffer[]}>, close: () => Promise<void>}}
 *   freeze는 정적 HTML과 두 화면의 다른 픽셀 비율·나눠 찍은 PNG를 돌려준다. 비율이 FREEZE_TOLERANCE보다 크면 같은
 *   화면이 아니므로 부른 쪽이 쓰지 않는다. 브라우저가 없거나, 문서를 열지 못하거나, 옮길 수 없는 내용이 있으면 코드 2
 */
export function createFreezer() {
  let folder = null, session = null;
  async function close() {
    const open = session;
    session = null;
    await open?.close();
    if (folder) rmSync(folder, {recursive: true, force: true});
    folder = null;
  }
  async function freeze(html, {width = 1200, height = 720} = {}) {
    const side = value => Math.min(MAX_SIDE, Math.max(1, Math.round(value)));
    const w = side(width), h = side(height);
    try {
      session ??= await openSession();
      folder ??= mkdtempSync(join(tmpdir(), "jbro-freeze-"));
      const {cdp} = session;
      const source = join(folder, "source.html"), target = join(folder, "frozen.html");
      writeFileSync(source, html, "utf8");
      const page = await openPage(cdp, source, w, h);
      const tall = Math.min(MAX_SIDE, Math.max(h, page.height));
      const before = await shoot(cdp, w, tall);
      const frozen = await serialize(cdp);
      writeFileSync(target, frozen, "utf8");
      await openPage(cdp, target, w, h);
      const after = await shoot(cdp, w, tall);
      return {html: frozen, ratio: differRatio(before, after), before, after};
    } catch (error) {
      await close();  // 연결이 끊겼을 수 있다. 다음 문서는 새 브라우저로 연다
      throw error;
    }
  }
  return {freeze, close};
}
