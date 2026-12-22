import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, readFileSync, rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {setTimeout as delay} from "node:timers/promises";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {findBrowser, launch, connect, newPage} from "./helpers/browser.mjs";
import {reviewAction, save} from "../skills/webd-library/features/document/document-store.mjs";
import {cleanups} from "./helpers/cleanup.mjs";

test("body를 생략한 프리셋의 눈 버튼은 원래 노드와 이벤트를 유지한다", {skip: !findBrowser()}, async t => {
  const defer = cleanups(t);
  const root = mkdtempSync(join(tmpdir(), "webd-tree-eye-"));
  defer(() => rmSync(root, {recursive: true, force: true}));
  const file = join(root, "input.html"), lib = join(root, "lib"), id = "tree-eye";
  writeFileSync(
      file,
      "<!doctype html><html><title>보기</title><header><h1>제목</h1></header><button>확인</button><script>document.querySelector(\"button\").onclick = e => e.target.textContent = \"동작\";</script></html>");
  save(lib, {file, id, name: "계층 눈 버튼"});
  const server = await startEditor({lib, id});
  defer(() => server.close());
  const browser = await launch(findBrowser());
  defer(() => browser.close());
  const page = await connect(browser.port);
  defer(() => page.close());
  await page.send("Page.navigate", {url: server.url});
  const eyeSelector = ".tree-eye[aria-label^=\"header \"]";
  for (let i = 0; i < 100 && !await page.evaluate(s => !!document.querySelector(s), eyeSelector); i++)
    await delay(80);
  const states = await page.evaluate(s => {
    const doc = document.querySelector("#frame").contentDocument;
    const header = doc.querySelector("header"), button = doc.querySelector("button");
    const visibility = () => doc.defaultView.getComputedStyle(header).visibility;
    const treeView = document.querySelector("[data-view=\"tree\"]");
    if (treeView.getClientRects().length) treeView.click();
    const eye = document.querySelector(s);
    eye.focus();
    eye.click();
    const keptFocus = document.activeElement === eye && eye.isConnected;
    const childEye = document.querySelector(".tree-item.in-hidden > .tree-row > .tree-eye");
    const inherited =
        childEye?.getAttribute("data-tip")?.includes("header") && childEye.getAttribute("aria-pressed") === "false";
    const hidden = visibility();
    document.querySelector("#undo").click();
    const restored = visibility();
    document.querySelector("#redo").click();
    document.querySelector(s).click();
    button.onclick({target: button});
    return [
      hidden, restored, visibility(), button === doc.querySelector("button"), button.textContent, keptFocus, inherited
    ];
  }, eyeSelector);
  assert.deepEqual(states, ["hidden", "visible", "visible", true, "동작", true, true]);
});

test(
    "두 편집 창에서 첫 의견 작성 후 CSS·구조 초안 복구와 동일한 형제의 연결을 보존한다",
    {skip: !findBrowser(), timeout: 90000}, async t => {
      const defer = cleanups(t);
      const root = mkdtempSync(join(tmpdir(), "webd-two-windows-"));
      defer(() => rmSync(root, {recursive: true, force: true}));
      const file = join(root, "input.html"), lib = join(root, "lib"), id = "two-windows";
      writeFileSync(
          file,
          "<!doctype html><html><head><style>button{padding:4px}</style></head><body><button>확인</button><button>확인</button></body></html>");
      const {dir} = save(lib, {file, id, name: "초안 검증"});
      const original = readFileSync(join(dir, "component.html"), "utf8");
      const server = await startEditor({lib, id});
      defer(() => server.close());
      const browser = await launch(findBrowser());
      defer(() => browser.close());
      const a = await connect(browser.port);
      defer(() => a.close());
      const b = await connect(browser.port, {wsUrl: await newPage(browser.port)});
      defer(() => b.close());
      async function wait(check) {
        for (let i = 0; i < 100; i++) {
          if (await check()) return;
          await delay(100);
        }
        assert.fail("대기 시간 초과: " + check);
      }
      const ready = c =>
          wait(() => c.evaluate(() => document.querySelector("#frame")?.contentDocument?.querySelector("button")));
      for (const c of [a, b]) {
        await c.send("Page.navigate", {url: server.url});
        await ready(c);
      }
      await a.evaluate(() => {
        const frame = document.querySelector("#frame").contentDocument;
        frame.querySelector("button").dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, cancelable: true}));
        [...document.querySelectorAll(".ctx-item")].find(b => b.textContent.includes("맨 뒤로")).click();
        document.querySelector("#tab-css").click();
        const css = document.querySelector("#css-0");
        css.focus();
        css.value += "\nbutton{color:purple}";
        css.dispatchEvent(new Event("input"));
        css.blur();
      });
      const draftPath = join(dir, ".draft.json");
      await wait(() => {
        try {
          const draft = JSON.parse(readFileSync(draftPath, "utf8"));
          return draft.body && draft.styles[0].includes("purple");
        } catch {
          return false;
        }
      });
      const draft = readFileSync(draftPath, "utf8");
      await b.evaluate(() => {
        document.querySelector("#tab-comments").click();
        document.querySelector("#frame").contentDocument.querySelector("button").click();
        document.querySelector("#comment-new").click();
        document.querySelector("#comment-text").value = "첫 번째 확인 버튼";
        document.querySelector("#comment-text").dispatchEvent(new Event("input", {bubbles: true}));
        document.querySelector("#comment-add").click();
      });
      await wait(() => b.evaluate(() => document.querySelectorAll("#comment-list article").length === 1));
      assert.equal(readFileSync(join(dir, "component.html"), "utf8"), original);
      assert.equal(readFileSync(draftPath, "utf8"), draft);
      await a.send("Page.reload");
      await wait(
          () => a.evaluate(
              () => [...document.querySelectorAll("#banner button")].some(b => b.textContent === "이어서 편집")));
      await ready(a);
      await a.evaluate(
          () => [...document.querySelectorAll("#banner button")].find(b => b.textContent === "이어서 편집").click());
      await wait(
          () => a.evaluate(
              () => document.querySelector("#frame").contentDocument.querySelector("style")?.textContent.includes(
                  "purple")));
      await a.evaluate(() => document.querySelector("#save").click());
      await wait(() => a.evaluate(() => document.querySelector("#save-choice")?.open));
      await a.evaluate(() => document.querySelector("#save-choice button[value=\"new\"]").click());
      await wait(() => readFileSync(join(dir, "component.html"), "utf8").includes("purple"));
      await wait(() => a.evaluate(() => document.querySelector("#save").disabled));
      const actual = readFileSync(join(dir, "component.html"), "utf8");
      assert.match(actual, /<button>확인<\/button><button data-webd-anchor="[^"]+">확인<\/button>/);
      assert.match(actual, /purple/);
      assert.doesNotMatch(actual, /data-webd-origin/);
      assert.equal(JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")).versions, 2);
    });

test("편집기 코멘트 → AI 적용 → 브라우저 Before·초안·저장 모달 → 종료", {skip: !findBrowser(), timeout: 90000}, async t => {
  const defer = cleanups(t);
  const root = mkdtempSync(join(tmpdir(), "webd-review-browser-"));
  defer(() => rmSync(root, {recursive: true, force: true}));
  const lib = join(root, "lib"), file = join(root, "source.html"), id = "review";
  writeFileSync(
      file,
      "<!doctype html><html><head><style>button { padding: 4px; font-size: 14px; } main { height: 100px; overflow: auto; } section { padding: 32px 0 160px; }</style></head><body><main><section><button>검토 대상</button></section></main></body></html>");
  const {dir} = save(lib, {file, id, name: "코멘트 검증"});
  const read = () => readFileSync(join(dir, "component.html"), "utf8");
  const review = (group, action, data) => reviewAction(lib, id, group, action, data);
  const server = await startEditor({lib, id});
  defer(() => server.close());
  const browser = await launch(findBrowser());
  defer(() => browser.close());
  const c = await connect(browser.port);
  defer(() => c.close());
  await c.send("Emulation.setDeviceMetricsOverride", {width: 1360, height: 850, deviceScaleFactor: 1, mobile: false});
  const click = id => c.evaluate(id => document.getElementById(id).click(), id);
  async function until(fn, arg) {
    const start = Date.now();
    do {
      if (await c.evaluate(fn, arg)) return;
      await delay(80);
    } while (Date.now() - start < 8000);
    throw new Error(
        "화면 대기 시간 초과: " + fn + " · " +
        await c.evaluate(
            () => document.querySelector("#state")?.textContent + " / " +
                document.querySelector("#comment-target")?.textContent + " / " +
                document.querySelector("#banner")?.textContent));
  }
  await c.send("Page.enable");
  await c.send("Page.navigate", {url: server.url});
  await until(() => document.querySelector("#frame")?.contentDocument?.querySelector("button"));
  await click("tab-comments");
  await until(() => document.querySelector("#comment-list")?.textContent.includes("코멘트 없음"));
  assert.equal(await c.evaluate(() => document.querySelector("#comment-order").disabled), false);
  await c.evaluate(() => {
    const order = document.querySelector("#comment-order");
    order.value = "asc";
    order.dispatchEvent(new Event("change"));
  });
  await click("comment-element-filter");
  await c.evaluate(() => document.querySelectorAll("[aria-label=\"코멘트 필터\"] [role=\"menuitemradio\"]")[1].click());
  await until(() => document.querySelector("#comment-list").textContent.includes("요소를 선택하세요"));
  await click("comment-element-filter");
  await c.evaluate(() => document.querySelectorAll("[aria-label=\"코멘트 필터\"] [role=\"menuitemradio\"]")[0].click());
  // 같은 문서에서 다른 대상 모델을 쓰는 패널을 띄워 ID, 강조 대상, 미리보기 호출을 확인한다.
  const isolated = await c.evaluate(async () => {
    const {reviewControls} = await import("/assets/review-ui.mjs");
    const {createReviewPanel} = await import("/assets/review-panel.mjs");
    const root = document.createElement("section"), comments = document.createElement("div"),
          versions = document.createElement("div");
    root.append(comments, versions);
    document.body.append(root);
    const region = {x: 4, y: 8}, ui = reviewControls(root);
    const calls = [];
    const adapter = {
      call: async (group, action, data) => {
        calls.push([group, action, data]);
        if (group === "versions")
          return action === "list" ? {current: "now", total: 2, files: ["old"]} : {html: "snapshot-key"};
        return {
          hash: "1",
          threads:
              [{id: "sprite", label: "아이콘 영역", state: "pending", updated: "2026-01-01", text: "조정", replies: []}]
        };
      },
      matching: () => region,
      selectionLabel: () => "아이콘 영역",
      selectedTarget: () => ({target: region}),
      reveal: item => calls.push(["reveal", item]),
      preview: item => calls.push(["preview", item]),
    };
    const panel = createReviewPanel({
      comments,
      versions,
      adapter,
      ui,
      redraw() {},
      message(text) {
        throw Error(text);
      }
    });
    try {
      panel.show("comments");
      await Promise.resolve();
      comments.querySelector(".review-summary").click();
      comments.querySelector(".review-anchor").click();
      panel.openComposer();
      const textarea = comments.querySelector("textarea");
      textarea.value = "위치 조정";
      textarea.dispatchEvent(new Event("input"));
      comments.querySelector(".ui-primary").click();
      await new Promise(resolve => setTimeout(resolve, 0));
      const separate = textarea.id !== "comment-text" && document.querySelector("#comment-text").value === "";
      const selected = panel.highlighted()[0] === region;
      panel.show("versions");
      await Promise.resolve();
      versions.querySelector("article button").click();
      await new Promise(resolve => setTimeout(resolve, 0));
      return separate && selected &&
          calls.some(([group, action, data]) => group === "comments" && action === "add" && data.target === region) &&
          calls.some(([action, item]) => action === "reveal" && item === region) &&
          calls.some(([action, item]) => action === "preview" && item === "snapshot-key");
    } finally {
      panel.dispose();
      root.remove();
    }
  });
  assert.equal(isolated, true);
  async function add(text, count) {
    await c.evaluate(text => {
      document.querySelector("#frame").contentDocument.querySelector("button").click();
      document.querySelector("#comment-new").click();
      document.querySelector("#comment-text").value = text;
      document.querySelector("#comment-text").dispatchEvent(new Event("input", {bubbles: true}));
      document.querySelector("#frame").contentDocument.querySelector("main").click();
      document.querySelector("#comment-add").click();
    }, text);
    await until(n => document.querySelectorAll("#comment-list article").length === n, count);
    assert.doesNotMatch(read(), /data-webd-anchor/);
  }
  await add("좌우 여백", 1);
  await add("글자 크기", 2);
  await until(() => document.querySelector("#comment-list article")?.innerText.includes("좌우 여백"));
  assert.ok(review("comments", "list").threads.every(t => t.target.startsWith("button:")));
  await click("comment-element-filter");
  await c.evaluate(() => document.querySelectorAll("[aria-label=\"코멘트 필터\"] [role=\"menuitemradio\"]")[1].click());
  await until(() => document.querySelectorAll("#comment-list article").length === 0);
  await c.evaluate(() => document.querySelector("#frame").contentDocument.querySelector("button").click());
  await until(() => document.querySelectorAll("#comment-list article").length === 2);
  await click("comment-element-filter");
  await c.evaluate(() => document.querySelectorAll("[aria-label=\"코멘트 필터\"] [role=\"menuitemradio\"]")[0].click());
  await c.send("Emulation.setDeviceMetricsOverride", {width: 390, height: 844, deviceScaleFactor: 1, mobile: false});
  await c.send("Emulation.setEmulatedMedia", {features: [{name: "prefers-color-scheme", value: "dark"}]});
  const point = await c.evaluate(() => {
    const r = document.querySelector("[data-view=\"style\"]").getBoundingClientRect();
    return {x: r.x + r.width / 2, y: r.y + r.height / 2};
  });
  await c.send("Input.dispatchMouseEvent", {type: "mousePressed", ...point, button: "left", clickCount: 1});
  await c.send("Input.dispatchMouseEvent", {type: "mouseReleased", ...point, button: "left", clickCount: 1});
  await until(
      () => document.body.dataset.mobilePane === "style" &&
          document.querySelector("#comment-new").getBoundingClientRect().width > 0);
  assert.ok(await c.evaluate(() => document.querySelector("#comment-composer").hidden));
  await click("comment-new");
  assert.equal(
      await c.evaluate(() => {
        const pane = document.querySelector("#pane-comments"), primary = document.querySelector("#comment-add");
        const sample = document.createElement("span");
        sample.style.color = primary.disabled ? "var(--disabled)" : "var(--on-accent)";
        pane.append(sample);
        const matches = getComputedStyle(primary).color === getComputedStyle(sample).color;
        sample.remove();
        return matches && matchMedia("(prefers-color-scheme: dark)").matches && pane.scrollWidth <= pane.clientWidth &&
            [...pane.querySelectorAll("button,select,textarea")].every(
                el => el.getBoundingClientRect().right <= innerWidth);
      }),
      true);
  if (process.env.WebD_REVIEW_CAPTURE) {
    const capture = await c.send("Page.captureScreenshot", {format: "png"});
    writeFileSync(
        process.env.WebD_REVIEW_CAPTURE.replace(/\.png$/, "-mobile.png"), Buffer.from(capture.data, "base64"));
  }
  await c.send("Emulation.setEmulatedMedia", {features: [{name: "prefers-color-scheme", value: "light"}]});
  await c.send("Emulation.setDeviceMetricsOverride", {width: 1360, height: 850, deviceScaleFactor: 1, mobile: false});
  await until(() => document.querySelector(".ov-b.ov-comment")?.getBoundingClientRect().width > 0);
  const aligned = () => {
    const frame = document.querySelector("#frame"), f = frame.getBoundingClientRect();
    const target = frame.contentDocument.querySelector("button").getBoundingClientRect();
    const box = document.querySelector(".ov-b.ov-comment")?.getBoundingClientRect();
    const scale = f.width / frame.offsetWidth;
    return box && Math.abs(box.left - f.left - target.left * scale) < 2 &&
        Math.abs(box.top - f.top - target.top * scale) < 2 && Math.abs(box.width - target.width * scale) < 2;
  };
  await until(aligned);
  assert.equal(
      await c.evaluate(() => document.querySelectorAll(".ov-m.ov-comment,.ov-p.ov-comment,.ov-c.ov-comment").length),
      0);
  await c.evaluate(() => document.querySelector(".stage-tools button[aria-label=\"확대\"]").click());
  await until(aligned);
  await c.evaluate(
      () => document.querySelector("#stage").dispatchEvent(
          new WheelEvent("wheel", {deltaY: 30, bubbles: true, cancelable: true})));
  await until(aligned);
  await c.evaluate(() => { document.querySelector("#frame").contentDocument.querySelector("main").scrollTop = 18; });
  await until(() => document.querySelector("#frame").contentDocument.querySelector("main").scrollTop === 18);
  await until(aligned);
  function apply(thread, from, to) {
    const info = review("comments", "show", {thread: thread});
    review("comments", "apply", {
      thread,
      text: to + " 반영",
      html: info.editingHtml.replace(from, to),
      baseHash: info.hash,
      revision: info.thread.revision
    });
  }
  const threads = review("comments", "list", {state: "pending", order: "asc"}).threads;
  await until(() => document.querySelector("#comment-waiting-count").hidden);
  await click("tab-css");
  apply(threads[0].id, "4px", "12px");
  apply(threads[1].id, "14px", "20px");
  await until(
      () => document.querySelector("#comment-waiting-count").innerText === "2" &&
          !document.querySelector("#comment-waiting-count").hidden);
  await click("tab-comments");
  await click("comment-waiting-count");
  await until(() => document.querySelector("[data-filter=\"waiting\"]").getAttribute("aria-pressed") === "true");
  await click("tab-comments");
  await until(() => document.querySelector("[data-filter=\"open\"]").getAttribute("aria-pressed") === "true");
  assert.equal(review("comments", "list", {state: "pending"}).threads.length, 0);
  await until(
      () => document.querySelectorAll("#comment-list small").length === 2 &&
          [...document.querySelectorAll("#comment-list small")].every(e => e.textContent.includes("확인 대기")));
  await c.evaluate(() => {
    const s = document.querySelector("#comment-order");
    s.value = "asc";
    s.dispatchEvent(new Event("change"));
  });
  await until(() => document.querySelector("#comment-list article")?.innerText.includes("좌우 여백"));
  await until(
      () => document.querySelector("#frame").contentDocument.querySelector("style")?.textContent.includes("20px"));
  await c.evaluate(() => {
    const frame = document.querySelector("#frame").contentDocument;
    frame.querySelector("button").click();
    frame.body.dispatchEvent(new KeyboardEvent("keydown", {key: "d", ctrlKey: true, bubbles: true, cancelable: true}));
  });
  await until(() => document.querySelector("#frame").contentDocument.querySelectorAll("button").length === 2);
  await click("tab-css");
  await c.evaluate(() => {
    const input = document.querySelector("#css-0");
    input.focus();
    input.value += "\nbutton { color: purple; }";
    input.dispatchEvent(new Event("input", {bubbles: true}));
    input.blur();
  });
  await until(() => !document.querySelector("#save").disabled);
  const draftPath = join(dir, ".draft.json");
  let draft;
  for (let i = 0; i < 60; i++) {
    try {
      draft = JSON.parse(readFileSync(draftPath, "utf8"));
    } catch {}
    if (draft?.body && draft.styles.join("").includes("purple")) break;
    await delay(100);
  }
  assert.match(draft.body, /data-webd-anchor/);
  assert.match(draft.styles.join(""), /purple/);
  await click("tab-comments");
  await until(() => document.querySelector("#comment-list article"));
  const openReply = (text, action) => c.evaluate(([text, action]) => {
    const card = [...document.querySelectorAll("#comment-list article")].find(
        e => e.querySelector(".review-question")?.textContent.includes(text));
    const summary = card.querySelector(".review-summary");
    if (summary.getAttribute("aria-expanded") === "false") summary.click();
    const button = [...card.querySelectorAll("button")].find(
        e => e.textContent === action || e.getAttribute("aria-label") === action);
    const more = button.closest("details");
    if (more && !more.open) more.querySelector("summary").click();
    button.click();
  }, [text, action]);
  await openReply("글자 크기", "변경 내역");
  assert.equal(
      await c.evaluate(
          () => document.querySelector(".review-summary[aria-expanded=\"true\"] .review-question")
                    .getClientRects()
                    .length),
      0);
  assert.equal(
      await c.evaluate(
          () => getComputedStyle(document.querySelector(".review-conversation:not([hidden]) [data-author=\"user\"]"))
                    .borderTopStyle),
      "solid");
  await until(() => document.querySelector("#comment-list pre:not([hidden])")?.textContent.includes("20px"));
  if (process.env.WebD_REVIEW_CAPTURE) {
    const capture = await c.send("Page.captureScreenshot", {format: "png"});
    writeFileSync(process.env.WebD_REVIEW_CAPTURE, Buffer.from(capture.data, "base64"));
  }
  await openReply("글자 크기", "변경 전후 비교");
  await until(
      () => document.querySelector("#review-preview")?.open &&
          document.querySelector("#review-frame")
              ?.contentDocument?.querySelector("style")
              ?.textContent.includes("14px"));
  await until(
      () => document.querySelector("#review-after-frame")
                ?.contentDocument?.querySelector("style")
                ?.textContent.includes("20px"));
  await c.evaluate(() => document.querySelector(".comparison-switch [data-mode=\"after\"]").click());
  assert.equal(await c.evaluate(() => document.querySelector(".comparison-viewport").dataset.mode), "after");
  await c.evaluate(() => document.querySelector(".comparison-switch [data-mode=\"split\"]").click());
  assert.equal(await c.evaluate(() => document.querySelector(".comparison-bar input").hidden), false);
  assert.match(
      await c.evaluate(
          () => document.querySelector("#review-frame")?.contentDocument?.querySelector("style").textContent),
      /12px/);
  await c.evaluate(() => document.querySelector("#review-preview button[value=\"cancel\"]").click());
  assert.equal(await c.evaluate(() => document.querySelector("#save").disabled), false);
  assert.deepEqual(JSON.parse(readFileSync(draftPath, "utf8")), draft);
  assert.equal(
      await c.evaluate(() => document.querySelector("#frame").contentDocument.querySelectorAll("button").length), 2);
  const count = review("versions", "list").total;
  for (const mode of ["cancel", "overwrite", "new"]) {
    if (mode === "new") {
      await click("tab-css");
      await c.evaluate(() => {
        const el = document.querySelector("#css-0");
        el.focus();
        el.value += "\n/* 재저장 */";
        el.dispatchEvent(new Event("input"));
        el.blur();
      });
    }
    if (mode === "overwrite")
      await c.evaluate(
          () => document.dispatchEvent(new KeyboardEvent("keydown", {key: "s", ctrlKey: true, bubbles: true})));
    else
      await click("save");
    await until(() => document.querySelector("#save-choice")?.open);
    await c.evaluate(mode => document.querySelector("#save-choice button[value=\"" + mode + "\"]").click(), mode);
    await until(() => !document.querySelector("#save-choice")?.open && !document.body.inert);
    if (mode !== "cancel") await until(() => document.querySelector("#save").disabled);
    assert.equal(review("versions", "list").total, count + (mode === "new" ? 1 : 0));
  }
  await click("tab-versions");
  await until(() => document.querySelectorAll("#version-list article").length >= 3);
  if (process.env.WebD_REVIEW_CAPTURE) {
    const capture = await c.send("Page.captureScreenshot", {format: "png"});
    writeFileSync(
        process.env.WebD_REVIEW_CAPTURE.replace(/\.png$/, "-versions.png"), Buffer.from(capture.data, "base64"));
  }
  assert.equal(await c.evaluate(() => document.querySelector("#version-prune").disabled), true);
  await c.evaluate(() => document.querySelector("#version-list article button:last-child").click());
  await until(() => document.querySelector("#review-confirm")?.open);
  await c.send("Input.dispatchKeyEvent", {type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27});
  await c.send("Input.dispatchKeyEvent", {type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27});
  await until(() => !document.querySelector("#review-confirm"));
  assert.equal(review("versions", "list").total, count + 1);
  await c.evaluate(() => document.querySelector("#tab-versions").focus());
  await c.send(
      "Input.dispatchKeyEvent", {type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37});
  await c.send(
      "Input.dispatchKeyEvent", {type: "keyUp", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37});
  // 오른쪽 탭 줄: 스타일·토큰·CSS·코멘트·버전·지침. 버전 왼쪽은 코멘트
  await until(
      () => document.activeElement.id === "tab-comments" &&
          document.activeElement.getAttribute("aria-selected") === "true");
  await click("tab-comments");
  await openReply("좌우 여백", "추가 수정 요청");
  await until(() => document.querySelector("#review-request")?.open);
  await c.send("Input.insertText", {text: "여백 재조정"});
  await c.evaluate(() => {
    const originalFetch = window.fetch;
    window.fetch = function(url, options) {
      if (String(url).endsWith("/comments") && JSON.parse(options.body).action === "request") {
        window.fetch = originalFetch;
        return Promise.resolve(Response.json({error: "전송 오류"}, {status: 503}));
      }
      return originalFetch.call(this, url, options);
    };
    document.querySelector("#review-request textarea").setSelectionRange(2, 2);
    document.querySelector("#review-request button[value=\"request\"]").click();
  });
  await until(() => document.querySelector("#review-request [role=alert]")?.textContent === "전송 오류");
  assert.equal(
      await c.evaluate(
          () => document.activeElement.value === "여백 재조정" && document.activeElement.selectionStart === 2),
      true);
  await c.evaluate(() => document.querySelector("#review-request button[value=\"request\"]").click());
  await until(() => document.querySelector("#comment-list").innerText.includes("여백 재조정"));
  apply(threads[0].id, "12px", "16px");
  await click("tab-comments");
  await until(() => document.querySelector("#comment-list").innerText.includes("16px 반영"));
  await openReply("좌우 여백", "코멘트 닫기");
  await until(() => document.querySelectorAll("#comment-list article").length === 1);
  await until(() => document.querySelector("#comment-waiting-count").textContent === "1");
  await c.evaluate(() => { document.querySelector("#comment-filter [data-filter=\"closed\"]").click(); });
  await until(() => document.querySelector("#comment-list small")?.textContent.includes("닫힘"));
  assert.equal(review("comments", "list", {state: "closed"}).threads[0].id, threads[0].id);
  await c.evaluate(() => document.querySelector(".review-undo button").click());
  await until(() => document.querySelectorAll("#comment-list article").length === 0);
  await click("tab-comments");
  await c.evaluate(() => document.querySelector("[data-filter=\"open\"]").click());
  await until(() => document.querySelectorAll("#comment-list article").length === 2);
  await openReply("좌우 여백", "코멘트 닫기");
  await until(() => document.querySelectorAll("#comment-list article").length === 1);
  await c.evaluate(() => document.querySelector("[data-filter=\"closed\"]").click());
  await openReply("좌우 여백", "다시 열기");
  await until(() => document.querySelectorAll("#comment-list article").length === 0);
  assert.equal(review("comments", "list", {state: "waiting"}).threads.length, 2);
  await c.evaluate(() => document.querySelector("[data-filter=\"open\"]").click());
  await openReply("좌우 여백", "코멘트 닫기");
  await until(() => document.querySelectorAll("#comment-list article").length === 1);
  await c.evaluate(() => document.querySelector("[data-filter=\"closed\"]").click());
  // 실제 이력을 정리한 후에도 닫힌 답글의 개별 스냅샷을 열 수 있다.
  for (let i = 0; i < 21; i++) {
    writeFileSync(file, read().replace("</body>", "<!-- 저장 " + i + " --></body>"));
    save(lib, {file, id});
  }
  await click("tab-versions");
  await until(() => !document.querySelector("#version-prune").disabled);
  await click("version-prune");
  await until(() => document.querySelector("#review-confirm")?.open);
  await c.evaluate(() => document.querySelector("#review-confirm button[value=\"confirm\"]").click());
  await until(() => document.querySelector("#version-prune").disabled);
  assert.equal(review("versions", "list").total, 20);
  await click("tab-comments");
  await openReply("좌우 여백", "변경 전후 비교");
  await until(
      () => document.querySelector("#review-preview")?.open &&
          document.querySelector("#review-frame")
              ?.contentDocument?.querySelector("style")
              ?.textContent.includes("4px"));
  await c.evaluate(() => document.querySelector("#review-preview button[value=\"cancel\"]").click());
  const latest = review("versions", "list");
  await click("tab-versions");
  await until(() => document.querySelectorAll("#version-list article").length === 19);
  await c.evaluate(() => document.querySelector("#version-list article button:last-child").click());
  await until(() => document.querySelector("#review-confirm")?.open);
  await c.evaluate(() => document.querySelector("#review-confirm button[value=\"confirm\"]").click());
  await until(() => document.querySelectorAll("#version-list article").length === 18);
  assert.ok(!review("versions", "list").files.includes(latest.files[0]));
  await click("tab-comments");
  writeFileSync(file, read().replace(/<button[^>]*>검토 대상<\/button>/, ""));
  save(lib, {file, id});
  await until(() => document.querySelector("#comment-list .review-heading")?.textContent.includes("대상 확인 필요"));
  await openReply("좌우 여백", "작성 당시 보기");
  await until(
      () => document.querySelector("#review-frame")?.contentDocument?.querySelector("button")?.textContent ===
          "검토 대상");
  const currentHash = review("comments", "list").hash;
  await until(hash => {
    const frame = document.querySelector("#frame");
    return new URL(frame.contentWindow.location.href).searchParams.get("h") === hash &&
        frame.contentDocument.readyState === "complete" &&
        frame.contentDocument.querySelectorAll("button").length === 1;
  }, currentHash);
  await c.evaluate(() => {
    document.querySelector("#review-preview button[value=\"cancel\"]").click();
    document.querySelector("#frame").contentDocument.querySelector("button").click();
  });
  const beforeRebind = read();
  await openReply("좌우 여백", "선택한 요소에 다시 연결");
  await until(() => !document.querySelector("#comment-list").innerText.includes("대상 확인 필요"));
  assert.equal(review("comments", "show", {thread: threads[0].id}).thread.target, "button:1");
  assert.equal(read(), beforeRebind);
});

test("빈 코멘트 창은 우클릭 후 늘어난 SVG 선택 네 개를 표시하고 저장한다", {skip: !findBrowser()}, async t => {
  const defer = cleanups(t);
  const root = mkdtempSync(join(tmpdir(), "webd-comment-selection-"));
  defer(() => rmSync(root, {recursive: true, force: true}));
  const file = join(root, "input.html");
  const paths = ["a", "b", "c", "d"].map(id => "<path id=\"" + id + "\" d=\"M0 0h10v10z\"/>");
  writeFileSync(file, "<!doctype html><html><body><svg>" + paths.join("") + "</svg></body></html>");
  const {dir} = save(root, {file, id: "paths", name: "경로"});
  const server = await startEditor({lib: root, id: "paths"});
  defer(() => server.close());
  const browser = await launch(findBrowser());
  defer(() => browser.close());
  const page = await connect(browser.port);
  defer(() => page.close());
  await page.send("Page.navigate", {url: server.url});
  for (let i = 0; i < 100 && !await page.evaluate(() => !!document.querySelector(".tree-pick")); i++)
    await delay(50);
  const counts = await page.evaluate(() => {
    const paths = document.querySelector("#frame").contentDocument.querySelectorAll("svg path");
    const pick = (node, ctrlKey) => node.dispatchEvent(new MouseEvent("click", {bubbles: true, ctrlKey}));
    pick(paths[0], false);
    pick(paths[1], true);
    paths[0].dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, cancelable: true}));
    document.querySelector(".ctx-item").click();  // 코멘트 추가: 요소 옆 코멘트 창
    const count = () => document.querySelector(".comment-popup .ui-badge")?.textContent;
    const before = count();
    pick(paths[2], true);
    pick(paths[3], true);
    const after = count();
    document.querySelector(".comment-popup textarea").value = "경로 네 개";
    document.querySelector(".comment-popup [aria-label^=\"코멘트 남기기\"]").click();
    return [before, after];
  });
  assert.deepEqual(counts, ["+1", "+3"]);
  for (let i = 0; i < 100 && await page.evaluate(() => document.querySelector(".comment-popup")?.dataset.mode !== "thread"); i++)
    await delay(50);
  const [thread] = JSON.parse(readFileSync(join(dir, ".comments.json"), "utf8"));
  assert.deepEqual(
      [thread, ...thread.additionalTargets].map(item => item.label).sort(), ["path#a", "path#b", "path#c", "path#d"]);
});

test("캔버스와 계층의 선택·해제를 편집과 같은 순서로 되돌리고 다시 실행한다", {skip: !findBrowser()}, async t => {
  const defer = cleanups(t);
  const root = mkdtempSync(join(tmpdir(), "webd-selection-history-"));
  defer(() => rmSync(root, {recursive: true, force: true}));
  const file = join(root, "input.html");
  writeFileSync(
      file,
      "<!doctype html><html><head><style>span{padding:2px}</style></head><body><span id=\"a\">A</span><span id=\"b\">B</span></body></html>");
  save(root, {file, id: "history", name: "선택 기록"});
  const server = await startEditor({lib: root, id: "history"});
  defer(() => server.close());
  const browser = await launch(findBrowser());
  defer(() => browser.close());
  const page = await connect(browser.port);
  defer(() => page.close());
  await page.send("Page.navigate", {url: server.url});
  for (let i = 0; i < 100 && !await page.evaluate(() => !!document.querySelector(".tree-pick")); i++)
    await delay(50);
  const states = await page.evaluate(() => {
    const frame = document.querySelector("#frame").contentDocument;
    const button = id => document.getElementById(id);
    const states = [];
    const snapshot = () => states.push([...document.querySelectorAll(".tree-item[aria-selected=\"true\"]")]
                                           .map(item => item.getAttribute("aria-label"))
                                           .join(","));
    const key = (key, ctrlKey = false, shiftKey = false) => frame.body.dispatchEvent(
        new KeyboardEvent("keydown", {key, ctrlKey, shiftKey, bubbles: true, cancelable: true}));
    frame.querySelector("#a").click();
    frame.querySelector("#a").click();
    document.querySelector("[aria-label=\"span#b\"] .tree-pick")
        .dispatchEvent(new MouseEvent("click", {ctrlKey: true, bubbles: true}));
    key("Escape");
    snapshot();
    key("z", true);
    snapshot();
    key("z", true);
    snapshot();
    button("undo").click();
    snapshot();
    const clean = button("undo").disabled && button("save").disabled;
    for (let i = 0; i < 3; i++) {
      button("redo").click();
      snapshot();
    }
    key("z", true);
    key("Delete");
    if (frame.querySelector("#b")) throw Error("삭제 검증 실패 " + button("state").textContent);
    button("undo").click();
    snapshot();
    button("undo").click();
    snapshot();
    frame.querySelector("#b").click();
    return {states, clean, branched: button("redo").disabled};
  });
  assert.deepEqual(states, {
    states: ["", "span#a,span#b", "span#a", "", "span#a", "span#a,span#b", "", "span#a,span#b", "span#a"],
    clean: true,
    branched: true
  });
});
