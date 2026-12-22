// 스타일 탭의 색 칩: CSS 값에서 색 찾기·읽기·쓰기와, 칩을 눌러 고른 색이 CSS에 적히는지 확인한다.
// 실행: node --test tests/color-swatches.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {findBrowser} from "./helpers/browser.mjs";
import {openEditor} from "./helpers/open-editor.mjs";

const CSS = `
:root { --accent: #E04060; }
body { margin: 0; width: 600px; height: 400px; background: #223; }
.box { position: absolute; left: 100px; top: 100px; width: 200px; height: 120px;
  color: white; background: linear-gradient(red 10%, rgba(0, 128, 255, 0.5) 90%); border: 2px solid var(--accent); }
`;

test(
    "색 칩은 값에서 그 색만 바꾸고 한 번 고친 것은 되돌리기 한 칸이다", {skip: !findBrowser(), timeout: 90000},
    async t => {
      const {page, pick, css, mouse, press, release, key, until, click} =
          await openEditor(t, {styles: CSS, body: `<div class="box">글자</div><p>옆</p>`, ready: ".box"});

      const read = await page.evaluate(async () => {
        const {findColors, readColor, writeColor} = await import("/assets/css-color.mjs");
        const find = (name, value) => findColors(name, value, (n, v) => CSS.supports(n, v)).map(color => color.text);
        return {
          gradient: find("background", "linear-gradient(red, #0f08 20%, hsl(200 50% 50% / .3)), url(#abc)"),
          names: [
            find("animation", "red 1s"), find("font-family", "tan, \"red\""), find("color", "inherit"),
            find("--c", "tomato"), find("--label", "tan box"), find("border", "1px solid var(--x, #fff)"),
            find("color", "red !important"), find("box-shadow", "0 0 2px rgb(from var(--a) r g b), 0 0 1px navy"),
            find("color", "color-mix(in srgb, red, #00f)"), find("color", "rgb(1 2")
          ],
          colors: [
            "#f00", "rgba(10, 20, 30, 0.25)", "transparent", "hsl(120 100% 50%)", "#11223380", "#ff000001",
            "oklch(0.5 0 0 / 0.004)"
          ].map(readColor),
          kept: ["#ff000001", "#12345603", "rgba(0, 0, 0, 0.004)"].map(
              text => writeColor(text, [1, 2, 3], readColor(text).alpha)),
          written: [
            writeColor("#fff", [171, 205, 239]), writeColor("#FFA", [171, 205, 239], 0.5),
            writeColor("rgba(0,0,0,.5)", [1, 2, 3], 0.25), writeColor("rgb(0 0 0 / .5)", [1, 2, 3], 1),
            writeColor("red", [255, 0, 170])
          ]
        };
      });
      assert.deepEqual(read.gradient, ["red", "#0f08", "hsl(200 50% 50% / .3)"]);
      assert.deepEqual(read.names, [[], [], [], ["tomato"], [], [], ["red"], ["navy"], ["red", "#00f"], []]);
      assert.deepEqual(read.colors, [
        {rgb: [255, 0, 0], alpha: 1}, {rgb: [10, 20, 30], alpha: 0.25}, {rgb: [0, 0, 0], alpha: 0},
        {rgb: [0, 255, 0], alpha: 1}, {rgb: [17, 34, 51], alpha: 0.5}, {rgb: [255, 0, 0], alpha: 0.004},
        {rgb: [99, 99, 99], alpha: 0.004}
      ]);
      assert.deepEqual(read.kept, ["#01020301", "#01020303", "rgba(1, 2, 3, 0.004)"]);
      assert.deepEqual(read.written, ["#abcdef", "#ABCDEF80", "rgba(1, 2, 3, 0.25)", "rgb(1, 2, 3)", "#ff00aa"]);

      const before = await css();
      await pick(".box");
      // 규칙 편집기는 스타일 탭 "직접 CSS" 섹션 안에 접혀 있다
      await page.evaluate(() => { document.querySelector("[data-section=\"css\"]").open = true; });
      const spot = (selector, x = 0.5, y = 0.5) => page.evaluate(([selector, x, y]) => {
        const node = document.querySelector(selector);
        node.scrollIntoView({block: "nearest"});
        const r = node.getBoundingClientRect();
        return {x: r.left + r.width * x, y: r.top + r.height * y};
      }, [selector, x, y]);
      const tap = async (selector, x, y) => {
        const at = await spot(selector, x, y);
        await mouse("mouseMoved", at, 0);
        await press(at);
        await release(at);
        await delay(60);
      };
      /** 스타일 탭에서 그 속성 줄에 표시를 붙여 고른다. */
      const mark = property => page.evaluate(property => {
        document.querySelector("[data-test]")?.removeAttribute("data-test");
        const row =
            [...document.querySelectorAll("#rules .decl")].find(row => row.querySelector(".nm").value === property);
        row.setAttribute("data-test", "");
        return row.querySelectorAll(".color-chips button").length;
      }, property);
      const now = () => page.evaluate(() => document.querySelector("[data-test] .vl")?.value);
      const isOpen = open => until(open => Boolean(document.querySelector(".ui-color-picker")) === open, open);
      const ROW = "[data-test] ";

      assert.equal(await mark("border"), 0, "var()로 정한 색은 토큰 줄에서 고친다");
      assert.equal(await mark("--accent"), 1);
      assert.equal(await mark("background"), 2);

      // 두 번째 색만 바뀌고 불투명도는 남는다.
      await tap(ROW + ".color-chips button:nth-child(2)");
      await isOpen(true);
      await tap(ROW + ".ui-color-field", 0.999, 0.002);
      assert.match(await now(), /^linear-gradient\(red 10%, rgba\(\d+, \d+, 25\d, 0\.5\) 90%\)$/);
      assert.equal(await css(), before, "줄을 벗어나기 전에는 원문 칸을 다시 쓰지 않는다");
      // 막대에서 누른 방향키는 불투명도만 바꾸고 캔버스의 요소는 그대로 둔다.
      await page.evaluate(() => document.querySelector(".ui-color-alpha").focus());
      await key("ArrowRight", {times: 10});
      assert.match(await now(), /, 0\.6\) 90%\)$/);
      await key("Escape");
      await isOpen(false);
      assert.equal(await now(), "linear-gradient(red 10%, rgba(0, 128, 255, 0.5) 90%)");

      // Esc 뒤에도 같은 칩에서 이어서 고칠 수 있고, 다른 곳을 누르면 확정된다.
      await tap(ROW + ".color-chips button:nth-child(1)");
      await isOpen(true);
      await page.evaluate(() => {
        const hex = document.querySelector(".ui-color-hex");
        hex.focus();
        hex.value = "#00aa88";
        hex.dispatchEvent(new Event("change"));
      });
      assert.equal(await now(), "linear-gradient(#00aa88 10%, rgba(0, 128, 255, 0.5) 90%)");
      await tap(".boxmodel");
      await isOpen(false);
      await until(() => document.querySelector("#blocks textarea").value.includes("linear-gradient(#00aa88 10%"));
      assert.equal(await css(), before.replace("red 10%", "#00aa88 10%"));
      await click("#undo");
      await until(() => document.querySelector("#blocks textarea").value.includes("linear-gradient(red 10%"));
      assert.equal(await css(), before);

      // 토큰 줄에서 고치면 정의가 바뀌고, 방금 쓴 색이 최근 색에 남아 있다.
      await mark("--accent");
      await tap(ROW + ".color-chips button");
      await isOpen(true);
      assert.equal(await page.evaluate(() => document.querySelector(".ui-color-recent button").ariaLabel), "#00AA88");
      await tap(ROW + ".ui-color-recent button");
      await tap(".boxmodel");
      await until(() => document.querySelector("#blocks textarea").value.includes("--accent: #00AA88;"));
    });
