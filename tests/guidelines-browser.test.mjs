import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from "node:fs";
import {cleanups} from "./helpers/cleanup.mjs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {reviewAction, save} from "../skills/webd-library/features/document/document-store.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {findBrowser, launch, connect} from "./helpers/browser.mjs";

test(
    "지침 탭에서 지정 사진·원문 저장, 외부 수정·충돌, 당시 지침 열람과 분리 복원",
    {skip: !findBrowser(), timeout: 90000}, async t => {
      const lib = mkdtempSync(join(tmpdir(), "guidelines-screen-"));
      const defer = cleanups(t);
      defer(() => rmSync(lib, {recursive: true, force: true}));
      const file = join(lib, "source.html"), image = join(lib, "재질 샘플.png"), id = "archive";
      const example = process.env.GUIDE_EXAMPLE_HTML;
      const html = example ?
          readFileSync(example, "utf8") :
          "<!doctype html><html><head><style>button{padding:12px}</style></head><body><button>기록 열기</button></body></html>";
      writeFileSync(file, html);
      writeFileSync(
          image,
          Buffer.from(
              "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8uAAAAAASUVORK5CYII=",
              "base64"));
      const photo = resolve(process.env.GUIDE_EXAMPLE_PHOTO || image);
      const {dir} = save(lib, {id, name: "별자리 기록", file});
      const live = () => reviewAction(lib, id, "guidelines", "show");
      const versions = () => reviewAction(lib, id, "versions", "list");
      const server = await startEditor({lib, id});
      defer(() => server.close());
      const browser = await launch(findBrowser());
      defer(() => browser.close());
      const c = await connect(browser.port);
      defer(() => c.close());
      const metrics = (width, height) =>
          c.send("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: false});
      const theme = value => c.send("Emulation.setEmulatedMedia", {features: [{name: "prefers-color-scheme", value}]});
      const wait = async (fn, arg) => {
        for (let i = 0; i < 100; i++) {
          if (await c.evaluate(fn, arg)) return;
          await delay(80);
        }
        throw Error(
            "화면 대기 시간 초과: " + fn + " / " +
            await c.evaluate(() => document.querySelector(".guide-status")?.textContent));
      };
      async function click(selector) {
        const point = await c.evaluate(sel => {
          const el = document.querySelector(sel);
          el.scrollIntoView({block: "nearest"});
          const r = el.getBoundingClientRect();
          return {x: r.x + r.width / 2, y: r.y + r.height / 2};
        }, selector);
        await c.send("Input.dispatchMouseEvent", {type: "mousePressed", ...point, button: "left", clickCount: 1});
        await c.send("Input.dispatchMouseEvent", {type: "mouseReleased", ...point, button: "left", clickCount: 1});
      }
      const button = (root, label) => c.evaluate(([root, label]) => {
        const b = [...document.querySelector(root).querySelectorAll("button")].find(
            el => el.textContent === label || el.getAttribute("aria-label") === label);
        if (!b || b.disabled) throw Error(label + " 사용 불가");
        b.click();
      }, [root, label]);
      const capture = async name => {
        if (process.env.GUIDE_CAPTURE) {
          const data = await c.send("Page.captureScreenshot", {format: "png"});
          writeFileSync(process.env.GUIDE_CAPTURE + "-" + name + ".png", Buffer.from(data.data, "base64"));
        }
      };
      await metrics(1360, 850);
      await theme("light");
      await c.send("Page.navigate", {url: server.url});
      await wait(() => document.querySelector("#frame")?.contentDocument?.querySelector("button"));
      await click("#tab-guidelines");
      await wait(() => document.querySelector("#guide-text"));
      const A =
          "금색은 보상에만 사용합니다.\n전투 HUD의 작은 본문에는 질감을 입히지 않습니다.\n\n새 기록을 추가할 때는 잠금 상태의 제목과 아이콘을 먼저 확인하고, 좁은 화면에서도 본문이 자연스럽게 줄바꿈되는지 검수합니다.";
      await click("#guide-text");
      await c.send("Input.insertText", {text: A});
      await button("#pane-guidelines", "지침 저장");
      await wait(() => document.querySelector(".guide-status").textContent === "저장했어요.");
      assert.equal(live().guidelines.text, A);
      await button("#pane-guidelines", "레퍼런스 추가");
      await wait(() => document.querySelector("#guide-add")?.open);
      await click("#guide-add textarea");
      await c.send("Input.insertText", {text: "표면의 결만 참고하고 색은 현재 팔레트를 유지합니다."});
      await button("#guide-add", "추가");
      assert.equal(
          await c.evaluate(
              () => document.querySelector("#guide-add")?.open &&
                  document.querySelector("#guide-add input[type=file]").validity.valueMissing),
          true);
      const {root} = await c.send("DOM.getDocument");
      const {nodeId} =
          await c.send("DOM.querySelector", {nodeId: root.nodeId, selector: "#guide-add input[type=file]"});
      await c.send("DOM.setFileInputFiles", {nodeId, files: [photo]});
      await button("#guide-add", "추가");
      await wait(() => document.querySelector(".guide-ref img")?.naturalWidth > 0);
      const ref = live().guidelines.references[0];
      assert.equal(ref.note, "표면의 결만 참고하고 색은 현재 팔레트를 유지합니다.");
      if (photo === image) rmSync(image);
      assert.ok(readFileSync(join(dir, ref.asset)).length > 0);
      await click(".guide-thumbnail");
      await wait(() => document.querySelector("#guide-photo img")?.naturalWidth > 0);
      await button("#guide-photo", "닫기");
      await wait(() => !document.querySelector("#guide-photo"));
      await capture("light");
      await theme("dark");
      await capture("dark");
      await metrics(390, 844);
      await c.evaluate(() => document.querySelector("[data-view=\"style\"]").click());
      await wait(() => document.querySelector("#guide-text")?.getBoundingClientRect().width > 0);
      assert.ok(await c.evaluate(() => {
        const p = document.querySelector("#pane-guidelines");
        return p.scrollWidth <= p.clientWidth && p.getBoundingClientRect().right <= innerWidth;
      }));
      await capture("mobile");
      await metrics(1360, 850);
      await theme("light");
      const setHtml = (mark, mode) => {
        writeFileSync(file, html.replace("</head>", "<!-- " + mark + " --></head>"));
        save(lib, {file, id, mode});
      };
      await c.evaluate(() => document.querySelector("#frame").contentDocument.querySelector("button").click());
      await button("#pane-guidelines", "레퍼런스 추가");
      await wait(() => document.querySelector("#guide-add")?.open);
      await c.evaluate(() => {
        const el = document.querySelector("#guide-add [aria-label=\"예시 종류\"]");
        el.value = "target";
        el.dispatchEvent(new Event("change"));
      });
      await button("#guide-add", "추가");
      await wait(() => document.querySelectorAll(".guide-ref").length === 2);
      const pinned = live().guidelines.references[1];
      assert.match(pinned.target, /button:/);
      await click(".guide-ref:nth-child(2) .ui-element-chip");
      await wait(() => document.querySelector("#review-frame")?.contentDocument?.querySelector("button"));
      await click("#review-preview button");
      await wait(() => !document.querySelector("#review-preview"));
      await click(".guide-ref:nth-child(2) summary");
      await button(".guide-ref:nth-child(2)", "메모 수정");
      await wait(() => document.querySelector("#guide-note")?.open);
      await click("#guide-note textarea");
      await c.send("Input.insertText", {text: "선택 당시 모습"});
      await button("#guide-note", "메모 저장");
      await wait(() => document.querySelector(".guide-ref:nth-child(2)")?.textContent.includes("선택 당시 모습"));
      await click(".guide-ref:nth-child(2) summary");
      await button(".guide-ref:nth-child(2)", "제거");
      await wait(() => document.querySelector("#guide-confirm")?.open);
      await button("#guide-confirm", "제거");
      await wait(() => document.querySelectorAll(".guide-ref").length === 1);
      setHtml("HTML 1", "overwrite");
      await click("#guide-text");
      await c.send("Input.insertText", {text: "편집 중"});
      assert.equal(await c.evaluate(() => document.querySelector(".guide-status").textContent), "저장 안 됨");
      const B = "금색은 보상과 최상위 장비에 사용합니다.";
      reviewAction(lib, id, "guidelines", "set", {text: B, revision: live().revision});
      await button("#pane-guidelines", "지침 저장");
      await wait(() => document.querySelector(".guide-status").textContent.includes("다시 조회"));
      assert.ok(await c.evaluate(() => document.querySelector("#guide-text").value.includes("편집 중")));
      assert.equal(live().guidelines.text, B);
      await button("#pane-guidelines", "다시 읽기");
      await wait(() => document.querySelector("#guide-confirm")?.open);
      await button("#guide-confirm", "다시 읽기");
      await wait(text => document.querySelector("#guide-text")?.value === text, B);
      setHtml("HTML 2");
      const versionA = versions().files[0];
      const endpoint = new URL("/api/" + id + "/restore", server.url);
      const restored = await fetch(endpoint, {
        method: "POST",
        headers: {"content-type": "application/json", "x-webd-token": new URL(server.url).searchParams.get("t")},
        body: JSON.stringify({file: versionA})
      });
      assert.equal(restored.status, 200);
      assert.equal(live().guidelines.text, B);
      assert.match(readFileSync(join(dir, "component.html"), "utf8"), /HTML 1/);
      await click("#tab-css");
      await wait(() => document.querySelector("#css-0"));
      await c.evaluate(() => {
        const css = document.querySelector("#css-0");
        css.focus();
        css.value += "\n/* 저장 전 편집 */";
        css.dispatchEvent(new Event("input", {bubbles: true}));
        css.blur();
      });
      await wait(() => !document.querySelector("#save").disabled);
      await click("#tab-versions");
      await wait(() => document.querySelector("#version-list article"));
      await c.evaluate(version => {
        const row = [...document.querySelectorAll("#version-list article")].find(
            el => el.querySelector("time").dataset.tip === version);
        [...row.querySelectorAll("button")].find(el => el.textContent === "당시 지침").click();
      }, versionA);
      await wait(text => document.querySelector(".guide-readonly")?.textContent === text, A);
      assert.equal(live().guidelines.text, B);
      const before = versions().total, beforeHtml = readFileSync(join(dir, "component.html"), "utf8");
      await capture("snapshot");
      await button("#pane-guidelines", "당시 지침 복원");
      await wait(() => document.querySelector("#guide-confirm")?.open);
      await button("#guide-confirm", "지침 복원");
      await wait(text => document.querySelector("#guide-text")?.value === text, A);
      assert.equal(live().guidelines.text, A);
      assert.equal(versions().total, before);
      assert.equal(readFileSync(join(dir, "component.html"), "utf8"), beforeHtml);
      assert.equal(await c.evaluate(() => document.querySelector("#save").disabled), false);
      await click("#tab-css");
      assert.ok(await c.evaluate(() => document.querySelector("#css-0").value.includes("저장 전 편집")));
    });
