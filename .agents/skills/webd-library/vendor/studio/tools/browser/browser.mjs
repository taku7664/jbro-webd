// browser.mjs — 설치된 Chrome·Edge·Chromium을 헤드리스로 띄우고 CDP로 조작한다. 의존성 없음, Node 22+ (내장 WebSocket).
// jbro-webd의 skills/webd/scripts/render-check.mjs에서 브라우저 찾기·실행·CDP 연결 부분만 가져왔다(검사 기능은 빼고).
// 브라우저를 새로 받지 않는다. 경로를 정하려면 JBRO_BROWSER 환경 변수(예전 이름 H2A_BROWSER도 읽음).
// 공용 도구: H2A 내보내기·html2tscn이 같이 쓴다.

import {spawn} from "node:child_process";
import {existsSync, mkdtempSync} from "node:fs";
import {rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {BLOCKED_PORTS} from "../../scripts/safe-port.mjs";

const CANDIDATES = {
  win32: [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ],
  linux: [
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge"
  ],
};

export function findBrowser() {
  const env = process.env.JBRO_BROWSER || process.env.H2A_BROWSER;
  if (env) return existsSync(env) ? env : null;
  return (CANDIDATES[process.platform] || CANDIDATES.linux).find((p) => p && existsSync(p)) || null;
}

/**
 * 디버깅 포트는 브라우저가 고른다(--remote-debugging-port=0). 그 포트가 fetch·WebSocket이 막는 포트면
 * 접속할 수 없으므로 닫고 다시 띄운다.
 */
export async function launch(exe, {start = launchOnce, args = []} = {}) {
  for (let i = 0;; i++) {
    const b = await start(exe, args);
    if (!BLOCKED_PORTS.has(Number(b.port)) || i >= 4) return b;
    await b.close();
  }
}

/** args: 덧붙일 실행 인자(예: 엔진 내보내기의 --force-color-profile=srgb). 허용 목록 밖의 인자는 받지 않는다. */
async function launchOnce(exe, args = []) {
  if (typeof exe !== "string" || !exe || exe.includes("\0"))
    throw new TypeError("브라우저 실행 파일 경로가 필요합니다.");
  const extra = extraArgs(args);
  const profile = mkdtempSync(join(tmpdir(), "h2a-render-"));
  const proc = spawn(
      exe,
      [
        "--headless=new",
        "--remote-debugging-port=0",
        `--user-data-dir=${profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--hide-scrollbars",
        "--mute-audio",
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        ...extra,
        "about:blank",
      ],
      {stdio: ["ignore", "ignore", "pipe"]});
  const stopped = new Promise((resolve) => proc.once("close", resolve));
  const running = () => proc.pid && proc.exitCode === null && proc.signalCode === null;
  let wsUrl;
  let cleanup;
  const close = () => cleanup ??= (async () => {
    if (running() && wsUrl) {
      // 브라우저가 자식 프로세스와 프로필을 닫을 시간을 준다.
      let ws;
      try {
        ws = new WebSocket(wsUrl);
        ws.addEventListener("open", () => ws.send(JSON.stringify({id: 1, method: "Browser.close"})), {once: true});
        const unreachable = new Promise((resolve) => ws.addEventListener("error", resolve, {once: true}));
        await Promise.race([stopped, unreachable, delay(2000, undefined, {ref: false})]);
      } catch {
        // 정상 종료 요청을 보낼 수 없으면 아래에서 실행한 프로세스만 종료한다.
      } finally {
        ws?.close();
      }
    }
    if (running()) proc.kill();
    const exited = await Promise.race([stopped.then(() => true), delay(10000, false, {ref: false})]);
    if (!exited) throw new Error(`검증 브라우저 종료를 확인하지 못했습니다: ${profile}`);
    try {
      await rm(profile, {recursive: true, force: true, maxRetries: 12, retryDelay: 150});
    } catch (cause) {
      throw new Error(`검증용 브라우저 폴더를 정리하지 못했습니다: ${profile}`, {cause});
    }
  })();

  try {
    wsUrl = await new Promise((ok, fail) => {
      let buf = "";
      const t = setTimeout(() => fail(new Error("브라우저가 15초 안에 열리지 않음")), 15000);
      const onData = (d) => {
        buf += d;
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
        if (m) {
          clearTimeout(t);
          proc.stderr.off("data", onData);
          proc.stderr.resume();
          ok(m[1]);
        }
      };
      proc.stderr.on("data", onData);
      proc.once("close", (c) => {
        clearTimeout(t);
        fail(new Error(`브라우저가 종료됨 (코드 ${c})`));
      });
      proc.once("error", (error) => {
        clearTimeout(t);
        fail(error);
      });
    });
    return {port: new URL(wsUrl).port, close};
  } catch (error) {
    await close();
    throw error;
  }
}

const EXTRA_ARGS =
    /^--(force-color-profile=srgb|disable-lcd-text|force-device-scale-factor=\d(?:\.\d{1,2})?|window-size=\d{1,5},\d{1,5})$/;
function extraArgs(args) {
  for (const a of args)
    if (typeof a !== "string" || !EXTRA_ARGS.test(a)) throw new TypeError(`허용하지 않는 브라우저 인자: ${a}`);
  return args;
}

// ---------- 아주 작은 CDP 클라이언트 ----------

/**
 * 새 창을 연다(탭이 아니라 창: 같은 창의 뒤쪽 탭은 화면에 안 보여 requestAnimationFrame이 멈춤).
 * 반환: 그 창의 웹소켓 주소(connect의 wsUrl로)
 */
export async function newPage(port) {
  const {webSocketDebuggerUrl: browserWs} = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(browserWs);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = () => fail(new Error("CDP 연결 실패"));
  });
  try {
    const targetId = await new Promise((ok, fail) => {
      const t = setTimeout(() => fail(new Error("새 창을 열지 못함(시간 초과)")), 10000);
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id === 1) {
          clearTimeout(t);
          m.error ? fail(new Error(m.error.message)) : ok(m.result.targetId);
        }
      };
      ws.send(JSON.stringify({id: 1, method: "Target.createTarget", params: {url: "about:blank", newWindow: true}}));
    });
    return `ws://127.0.0.1:${port}/devtools/page/${targetId}`;
  } finally {
    ws.close();
  }
}

/** 탭 하나에 CDP로 붙는다. wsUrl을 주면 그 탭(newPage로 연 탭 등), 없으면 첫 탭 */
export async function connect(port, {wsUrl} = {}) {
  let url = wsUrl;
  if (!url) {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    url = list.find((t) => t.type === "page").webSocketDebuggerUrl;
  }
  const ws = new WebSocket(url);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = () => fail(new Error("CDP 연결 실패"));
  });
  let id = 0;
  const pending = new Map();
  const waiters = [];
  const listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const {ok, fail} = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? fail(new Error(msg.error.message)) : ok(msg.result);
    } else if (msg.method) {
      for (const w of [...waiters])
        if (w.method === msg.method) {
          w.ok(msg.params);
        }
      for (const l of listeners)
        if (l.method === msg.method) l.fn(msg.params);
    }
  };
  const send = (method, params = {}) => new Promise((ok, fail) => {
    pending.set(++id, {ok, fail});
    ws.send(JSON.stringify({id, method, params}));
  });
  const once = (method, timeout = 20000, signal) => new Promise((ok, fail) => {
    signal?.throwIfAborted();
    const abort = () => w.reject(signal.reason);
    function detach() {
      clearTimeout(t);
      signal?.removeEventListener("abort", abort);
      const index = waiters.indexOf(w);
      if (index !== -1) waiters.splice(index, 1);
    }
    const w = {
      method,
      ok: (p) => {
        detach();
        ok(p);
      },
      reject(error) {
        detach();
        fail(error);
      }
    };
    const t = setTimeout(() => { w.reject(new Error(`${method} 대기 시간 초과`)); }, timeout);
    waiters.push(w);
    signal?.addEventListener("abort", abort, {once: true});
  });
  const evaluate = async (fn, arg, ...helpers) => {
    const args = [JSON.stringify(arg ?? null), ...helpers.map((helper) => `(${helper.toString()})`)];
    const r = await send(
        "Runtime.evaluate",
        {expression: `(${fn.toString()})(${args.join(", ")})`, awaitPromise: true, returnByValue: true});
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const on = (method, fn) => listeners.push({method, fn});
  // 탭이나 브라우저가 죽어 연결이 끊기면 기다리던 요청을 모두 실패로 끝낸다(영원히 기다리지 않게)
  ws.onclose = () => {
    for (const {fail} of pending.values())
      fail(new Error("CDP 연결이 끊김"));
    pending.clear();
  };
  return {send, once, evaluate, on, close: () => ws.close()};
}
