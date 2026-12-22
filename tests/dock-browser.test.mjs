import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {cleanups} from "./helpers/cleanup.mjs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {setTimeout as delay} from "node:timers/promises";
import {save} from "../skills/webd-library/features/document/document-store.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {findBrowser, launch, connect} from "./helpers/browser.mjs";

test(
    "도킹: 실제 드래그로 분할·취소·재도킹, 캔버스 문서와 초안 보존, 배치 복원",
    {skip: !findBrowser(), timeout: 60000},
    async (t) => {
      const lib = mkdtempSync(join(tmpdir(), "webd-docking-"));
      const defer = cleanups(t);
      defer(() => rmSync(lib, {recursive: true, force: true}));
      const file = join(lib, "fixture.html");
      writeFileSync(file, "<!doctype html><body><button>비교</button></body>");
      save(lib, {file, id: "dock", name: "도킹 검증"});
      const server = await startEditor({lib, id: "dock"});
      defer(() => server.close());
      const browser = await launch(findBrowser());
      defer(() => browser.close());
      const c = await connect(browser.port);
      defer(() => c.close());
      await c.send("Emulation.setDeviceMetricsOverride", {
        width: 1400,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await c.send("Page.navigate", {url: server.url});
      async function wait(fn) {
        for (let i = 0; i < 100; i++) {
          if (await c.evaluate(fn)) return;
          await delay(60);
        }
        assert.fail(fn.toString());
      }
      const point = (selector, x, y) => c.evaluate(
          ([s, x, y]) => {
            const r = document.querySelector(s).getBoundingClientRect();
            return {x: r.left + r.width * x, y: r.top + r.height * y};
          },
          [selector, x, y],
      );
      const send = (type, p) => c.send("Input.dispatchMouseEvent", {
        type,
        ...p,
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        clickCount: 1,
      });
      async function drag(key, to, x, y, cancel = false, group = false) {
        const handle = group ? ".dock-head:has(#tab-" + key + ") .ui-drag-handle" : "#tab-" + key;
        await send("mousePressed", await point(handle, 0.5, 0.5));
        let dst = await point(to, x, y);
        await send("mouseMoved", dst);
        const side = x < .2 ? "left" : x > .8 ? "right" : y > .8 ? "bottom" : "center";
        dst = await point(".dock-marker[data-scope=\"panel\"][data-side=\"" + side + "\"]", .5, .5);
        await send("mouseMoved", dst);
        await wait(() => !document.querySelector(".dock-preview").hidden);
        if (cancel) await c.send("Input.dispatchKeyEvent", {type: "keyDown", key: "Escape", code: "Escape"});
        await send("mouseReleased", dst);
      }
      await wait(() => document.querySelector("#frame")?.contentDocument?.querySelector("button"));
      assert.ok(await c.evaluate(() => document.querySelector("#comment-composer").hidden));
      await c.evaluate(() => {
        const doc = document.querySelector("#frame").contentDocument;
        doc.querySelector("button").dispatchEvent(new doc.defaultView.MouseEvent("contextmenu", {bubbles: true}));
        [...document.querySelectorAll(".ctx-item")].find(item => item.textContent.startsWith("코멘트 추가")).click();
      });
      // 우클릭 "코멘트 추가"는 요소 옆 코멘트 창을 연다. 패널 작성칸은 닫힌 채다
      assert.ok(await c.evaluate(
          () => document.activeElement.closest(".comment-popup") &&
              document.querySelector(".comment-popup .ui-chip-name").textContent.includes("button")));
      assert.ok(await c.evaluate(() => document.querySelector("#comment-composer").hidden));
      await c.evaluate(() => document.querySelector(".comment-popup [aria-label=\"닫기\"]").click());
      assert.ok(await c.evaluate(() => document.querySelector(".comment-popup").hidden));
      await c.evaluate(() => {
        document.querySelector("#tab-comments").click();
        document.querySelector("#comment-new").click();
        document.querySelector("#comment-text").value = "작성 중";
        window.originalDockDocument = document.querySelector("#frame").contentDocument;
      });
      await drag("comments", ".tree-panel", 0.5, 0.9, true);
      assert.equal(await c.evaluate(() => document.querySelectorAll(".dock-head").length), 3);
      await drag("comments", ".tree-panel", 0.5, 0.9);
      await c.evaluate(() => document.querySelector("#tab-versions").click());
      assert.ok(
          await c.evaluate(
              () =>
                  !document.querySelector("#pane-comments").hidden && !document.querySelector("#pane-versions").hidden,
              ),
      );
      const toolbarAtCanvasTop = () => c.evaluate(() => {
        const panel = document.querySelector(".stage-wrap").getBoundingClientRect();
        const toolbar = document.querySelector("#timeline").getBoundingClientRect();
        const states = document.querySelector("#preview-state-row").getBoundingClientRect();
        const stage = document.querySelector("#stage").getBoundingClientRect();
        const mode = document.querySelector(".mode-bar").getBoundingClientRect();
        const zoom = document.querySelector(".stage-tools").getBoundingClientRect();
        return Boolean(document.querySelector(".appbar .ui-doc-tools #undo")) && states.width > 0 &&
            document.querySelector("#preview-frames").hidden && mode.top === stage.top + 12 &&
            mode.right === stage.right - 12 && mode.bottom <= zoom.top && toolbar.height > 0 &&
            toolbar.top === panel.top && toolbar.left === panel.left && toolbar.right === panel.right &&
            toolbar.bottom <= stage.top;
      });
      assert.ok(await toolbarAtCanvasTop());
      await drag("canvas", "#pane-versions", 0.93, 0.5);
      assert.ok(await toolbarAtCanvasTop());
      const floatCanvas = () => c.evaluate(
          () => document.querySelector("#tab-canvas").closest(".dock-head").querySelector(".dock-float").click(),
      );
      await floatCanvas();
      await wait(() => document.querySelector(".dock-window"));
      assert.ok(await toolbarAtCanvasTop());
      await floatCanvas();
      await wait(() => !document.querySelector(".dock-window"));
      assert.ok(
          await c.evaluate(
              () => window.originalDockDocument === document.querySelector("#frame").contentDocument &&
                  document.querySelector("#comment-text").value === "작성 중",
              ),
      );
      const before = await c.evaluate(() => localStorage.getItem("webd-studio-dock-layout-v2"));
      await c.send("Page.reload");
      await wait(
          () => !window.originalDockDocument &&
              document.querySelector("#frame")?.contentDocument?.querySelector("button") &&
              document.querySelectorAll(".dock-head").length === 4 && !document.querySelector("#pane-comments").hidden,
      );
      assert.equal(await c.evaluate(() => localStorage.getItem("webd-studio-dock-layout-v2")), before);
      await c.evaluate(
          () => document.querySelector("#tab-comments").closest(".dock-head").querySelector(".dock-float").click(),
      );
      await drag("canvas", "#pane-comments", 0.5, 0.5);
      const members = () => c.evaluate(
          () => [...document.querySelector("#tab-canvas").closest(".dock-head").querySelectorAll("[role=\"tab\"]")].map(
              (t) => t.dataset.panel,
              ),
      );
      assert.deepEqual(await members(), ["comments", "canvas"]);
      await drag("canvas", "#pane-versions", 0.9, 0.5, true, true);
      assert.ok(await c.evaluate(() => document.querySelector(".dock-window") !== null));
      await drag("canvas", "#pane-versions", 0.9, 0.5, false, true);
      assert.deepEqual(await members(), ["comments", "canvas"]);
      assert.ok(
          await c.evaluate(
              () => !document.querySelector(".dock-window") &&
                  document.querySelector("#tab-canvas").getAttribute("aria-selected") === "true",
              ),
      );
      await drag("canvas", ".tree-panel", 0.5, 0.5, false, true);
      assert.deepEqual(await members(), ["tree", "components", "comments", "canvas"]);

      await drag("versions", ".stage-wrap", 0.1, 0.5);
      await drag("css", "#pane-versions", 0.5, 0.5);
      await c.evaluate(() => document.querySelector("#tab-versions").click());
      const grip = ".dock-head:has(#tab-versions) .ui-drag-handle";
      const start = await point(grip, 0.5, 0.5);
      const end = {x: start.x + 32, y: start.y + 58};
      for (const cancel of [true, false]) {
        await send("mousePressed", start);
        await send("mouseMoved", end);
        const during = await point(grip, 0.5, 0.5);
        assert.ok(
            Math.abs(during.x - end.x) < 2 && Math.abs(during.y - end.y) < 2,
            "도킹된 그룹도 누른 채 끌면 손잡이가 포인터를 따라간다",
        );
        if (cancel) await c.send("Input.dispatchKeyEvent", {type: "keyDown", key: "Escape", code: "Escape"});
        await send("mouseReleased", end);
        assert.deepEqual(await point(grip, 0.5, 0.5), cancel ? start : end);
      }
      assert.ok(
          await c.evaluate(
              () => !!document.querySelector(".dock-window") &&
                  document.querySelector("#tab-css").closest(".dock-head") ===
                      document.querySelector("#tab-versions").closest(".dock-head"),
              ),
      );
      await send("mousePressed", await point("#tab-css", .5, .5));
      await send("mouseMoved", await point(".tree-panel:not([hidden]), .stage-wrap:not([hidden])", .5, .5));
      const outer = await point(".dock-marker[data-scope=\"workspace\"][data-side=\"bottom\"]", .5, .5);
      await send("mouseMoved", outer);
      const motion = await c.evaluate(() => {
        const p = document.querySelector(".dock-preview"), mark = document.querySelector(".dock-marker.is-over");
        return !p.hidden && mark && !/^0s(, 0s)*$/.test(getComputedStyle(mark).transitionDuration) &&
            getComputedStyle(p).transitionProperty.includes("width");
      });
      assert.ok(motion, "활성 표적과 미리보기 영역에 전환을 적용한다");
      await send("mouseReleased", outer);
      const root = await c.evaluate(() => JSON.parse(localStorage.getItem("webd-studio-dock-layout-v2")).root);
      assert.equal(root.axis, "y");
      assert.deepEqual(root.second.tabs, ["css"]);
      assert.ok(await c.evaluate(() => document.querySelector(".dock-guides").hidden));
      await c.send("Emulation.setEmulatedMedia", {features: [{name: "prefers-reduced-motion", value: "reduce"}]});
      assert.equal(
          await c.evaluate(() => getComputedStyle(document.querySelector(".dock-preview")).transitionDuration), "0s");
    },
);
