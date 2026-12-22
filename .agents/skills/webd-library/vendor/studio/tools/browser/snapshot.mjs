// snapshot.mjs — HTML 파일 한 장을 헤드리스 Chrome·Edge로 그려 PNG로 찍는다(라이브러리 썸네일 등).
// 브라우저 하나를 띄워 두고 요청은 차례로 처리한다. 마지막 요청 뒤 IDLE_MS 동안 쓰지 않으면 닫는다.
// 애니메이션은 0초에 세우고, 글꼴은 잠시만 기다린다(외부 글꼴이 막혀도 찍는다). 배경은 투명으로 둔다.
import {pathToFileURL} from "node:url";
import {connect, findBrowser, launch} from "./browser.mjs";

const IDLE_MS = 20000;
const LOAD_MS = 15000;
const MAX_SIDE = 8192;

let session = null, idle = null, chain = Promise.resolve();

async function open() {
  if (session) return session;
  const exe = findBrowser();
  if (!exe) throw Object.assign(new Error("Edge·Chrome을 찾지 못했습니다. JBRO_BROWSER에 경로를 넣으세요."), {code: 2});
  const browser = await launch(exe, {args: ["--force-color-profile=srgb"]});
  try {
    const cdp = await connect(browser.port);
    await cdp.send("Page.enable");
    session = {browser, cdp};
    return session;
  } catch (error) {
    await browser.close().catch(() => {});
    throw error;
  }
}

/** 띄워 둔 브라우저를 닫는다(서버를 닫을 때·테스트 끝에). */
export async function closeSnapshots() {
  clearTimeout(idle);
  const s = session;
  session = null;
  if (!s) return;
  s.cdp.close();
  await s.browser.close().catch(() => {});
}

function settle() {
  return Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 3000))]).then(async () => {
    for (const a of document.getAnimations()) {
      try {
        a.pause();
        a.currentTime = 0;
      } catch {}
    }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

async function shoot(file, width, height, scale) {
  const {cdp} = await open();
  await cdp.send("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: false});
  await cdp.send("Emulation.setDefaultBackgroundColorOverride", {color: {r: 0, g: 0, b: 0, a: 0}});
  const loaded = cdp.once("Page.loadEventFired", LOAD_MS).catch(() => {});
  await cdp.send("Page.navigate", {url: pathToFileURL(file).href});
  await loaded;
  const r = await cdp.send(
      "Runtime.evaluate", {expression: `(${settle})()`, awaitPromise: true, returnByValue: true, timeout: 8000});
  if (r.exceptionDetails) throw new Error("문서를 준비하지 못했습니다.");
  const s = await cdp.send(
      "Page.captureScreenshot", {format: "png", clip: {x: 0, y: 0, width, height, scale}, fromSurface: true});
  await cdp.send("Page.navigate", {url: "about:blank"}).catch(() => {});
  return Buffer.from(s.data, "base64");
}

/**
 * file(HTML)을 width×height 화면으로 그려 PNG Buffer를 돌려준다. max를 주면 긴 변이 max를 넘지 않게 줄여 찍는다.
 * 요청은 한 번에 하나씩 처리한다(같은 브라우저를 재사용).
 */
export function snapshotHtml(file, {width = 1200, height = 720, max = 0} = {}) {
  const w = Math.round(Number(width)), h = Math.round(Number(height));
  if (!(w >= 1 && h >= 1 && w <= MAX_SIDE && h <= MAX_SIDE))
    return Promise.reject(Object.assign(new Error(`화면 크기가 올바르지 않습니다: ${width}x${height}`), {code: 1}));
  const scale = max > 0 ? Math.min(1, max / Math.max(w, h)) : 1;
  const run = chain.then(async () => {
    clearTimeout(idle);
    try {
      return await shoot(file, w, h, scale);
    } catch (error) {
      await closeSnapshots();  // 브라우저가 이상해졌으면 다음 요청 때 새로 띄운다
      throw error;
    } finally {
      if (session) {
        idle = setTimeout(() => closeSnapshots(), IDLE_MS);
        idle.unref?.();
      }
    }
  });
  chain = run.catch(() => {});
  return run;
}
