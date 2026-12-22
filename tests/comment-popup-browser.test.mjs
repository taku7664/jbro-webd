// 코멘트 창: 요소를 고르고 Ctrl+Alt+M으로 요소 옆에 창을 띄워 쓰고, AI가 읽는 동안 "답하는 중"과 답글이 바로 보이며,
// 마커를 누르면 같은 스레드가 다시 열리고 창에서 이어서 요청할 수 있다.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";

import {startHome} from "../skills/webd-library/scripts/home-server.mjs";
import {fileTarget, openDocument} from "../skills/webd-library/features/document/document-session.mjs";
import {findBrowser, launch, connect} from "./helpers/browser.mjs";
import {cleanups} from "./helpers/cleanup.mjs";

test("코멘트 창으로 쓰고 AI 답글을 바로 보고 마커로 다시 연다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const defer = cleanups(t);
  const root = mkdtempSync(join(tmpdir(), "webd-popup-"));
  defer(() => rmSync(root, {recursive: true, force: true}));
  const before = process.env.WEBD_HOME;
  process.env.WEBD_HOME = join(root, "home");
  defer(() => {
    if (before === undefined) delete process.env.WEBD_HOME;
    else process.env.WEBD_HOME = before;
  });
  const lib = join(root, "라이브러리"), html = join(root, "카드.html");
  writeFileSync(html, "<html><head><style>button{position:absolute;left:80px;top:120px;width:160px;height:60px}</style></head><body><button>구매하기</button></body></html>");
  const home = await startHome({lib});
  defer(() => home.close());
  const session = await openDocument(fileTarget(html));
  session.commit({path: join(lib, "카드.jwebd")});
  session.cleanup();
  const editorUrl = await home.openDocument(join(lib, "카드.jwebd"));
  const agent = async body => {
    const r = await fetch(new URL("/api/agent/comments", home.url), {
      method: "POST", headers: {"x-webd-token": home.token, "content-type": "application/json"}, body: JSON.stringify(body)
    });
    const data = await r.json();
    assert.equal(r.status, 200, JSON.stringify(data));
    return data;
  };

  const browser = await launch(findBrowser());
  defer(() => browser.close());
  const page = await connect(browser.port);
  defer(() => page.close());
  await page.send("Emulation.setDeviceMetricsOverride", {width: 1440, height: 900, deviceScaleFactor: 1, mobile: false});
  await page.send("Page.navigate", {url: editorUrl});
  async function until(fn, arg, tries = 120) {
    for (let i = 0; i < tries; i++) {
      if (await page.evaluate(fn, arg)) return;
      await delay(50);
    }
    assert.fail("화면 대기 시간 초과 " + fn);
  }
  await until(() => document.querySelector("#frame")?.contentDocument?.querySelector("button"));
  const point = await page.evaluate(() => {
    const frame = document.querySelector("#frame"), f = frame.getBoundingClientRect();
    const scale = f.width / frame.clientWidth, r = frame.contentDocument.querySelector("button").getBoundingClientRect();
    return {x: f.left + (r.left + r.width / 2) * scale, y: f.top + (r.top + r.height / 2) * scale, right: f.left + r.right * scale};
  });
  for (const type of ["mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", {type, x: point.x, y: point.y, button: "left", clickCount: 1});
  await page.send("Input.dispatchKeyEvent", {type: "rawKeyDown", modifiers: 3, key: "m", code: "KeyM", windowsVirtualKeyCode: 77});
  await page.send("Input.dispatchKeyEvent", {type: "keyUp", modifiers: 3, key: "m", code: "KeyM", windowsVirtualKeyCode: 77});
  await until(() => {
    const box = document.querySelector(".comment-popup");
    return box && !box.hidden && box.dataset.mode === "compose" && document.activeElement?.closest(".comment-popup");
  });
  // 캔버스가 맞춤 보기로 움직이는 동안에도 창은 요소 오른쪽을 따라간다
  await until(() => {
    const frame = document.querySelector("#frame"), f = frame.getBoundingClientRect();
    const r = frame.contentDocument.querySelector("button").getBoundingClientRect(), scale = f.width / frame.clientWidth;
    const box = document.querySelector(".comment-popup").getBoundingClientRect();
    return box.left >= f.left + r.right * scale && Math.abs(box.top - (f.top + r.top * scale)) < 2;
  });
  assert.match(await page.evaluate(() => document.querySelector(".comment-popup .ui-chip-name").textContent), /button|구매/);

  await page.send("Input.insertText", {text: "버튼을 더 크게"});
  await page.send("Input.dispatchKeyEvent", {type: "rawKeyDown", modifiers: 2, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13});
  await until(() => document.querySelector(".comment-popup")?.dataset.mode === "thread" &&
      document.querySelector(".comment-popup-messages")?.textContent.includes("버튼을 더 크게"));
  const {threads} = await agent({doc: "카드.jwebd", action: "list"});
  assert.equal(threads.length, 1);
  const id = threads[0].id;

  // AI가 스레드를 읽으면 "답하는 중", 답하면 표시가 내려가고 답글이 보인다(편집기 SSE)
  await agent({doc: "카드.jwebd", action: "show", thread: id});
  await until(() => document.querySelector(".comment-popup-working"));
  await agent({doc: "카드.jwebd", action: "reply", thread: id, text: "높이를 72px로 할까요?"});
  await until(() => !document.querySelector(".comment-popup-working") &&
      [...document.querySelectorAll(".comment-popup .review-message[data-author=ai]")].some(m => m.textContent.includes("72px")),
      undefined, 40);
  assert.equal(await page.evaluate(() => document.querySelector(".comment-popup-state").textContent), "확인 대기");

  // 창을 닫고 코멘트 탭의 마커를 누르면 같은 스레드가 열린다
  await page.evaluate(() => document.querySelector(".comment-popup [aria-label='창 닫기']").click());
  await until(() => document.querySelector(".comment-popup").hidden);
  await page.evaluate(() => document.querySelector("#tab-comments").click());
  await until(() => document.querySelector(".comment-marker"));
  const marker = await page.evaluate(() => {
    const r = document.querySelector(".comment-marker").getBoundingClientRect();
    return {x: r.x + r.width / 2, y: r.y + r.height / 2};
  });
  for (const type of ["mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", {type, x: marker.x, y: marker.y, button: "left", clickCount: 1});
  await until(() => !document.querySelector(".comment-popup").hidden &&
      document.querySelector(".comment-popup-messages")?.textContent.includes("72px"));

  // 창에서 이어서 요청하면 스레드가 미처리로 돌아간다
  await page.evaluate(() => document.querySelector(".comment-popup textarea").focus());
  await page.send("Input.insertText", {text: "네, 그렇게 해 주세요"});
  await page.evaluate(() => document.querySelector(".comment-popup [aria-label^='보내기']").click());
  await until(() => document.querySelector(".comment-popup-state")?.textContent === "미처리");
  const after = await agent({doc: "카드.jwebd", action: "list"});
  assert.deepEqual(after.threads[0].replies.map(r => r.author), ["ai", "user"]);
});
