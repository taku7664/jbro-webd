// 스타일 탭 시각 섹션: 값이 토큰인지 읽기·출처 정하기(계산)와, 섹션 컨트롤로 적고 지우고 되돌리는 실제 조작.
// 실행: node --test tests/style-sections.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {SECTIONS, sourceOf, tokenLabel, tokenOf} from "../skills/webd-library/ui/style-props.mjs";
import {instanceHtml, instanceOverrides, readMaster, resetInstance} from "../skills/webd-library/ui/components.mjs";
import {findBrowser} from "./helpers/browser.mjs";
import {openEditor, CTRL} from "./helpers/open-editor.mjs";

test("토큰 읽기: 값이 var() 하나일 때만 토큰이고, 경로가 있으면 경로로 보인다", () => {
  assert.equal(tokenOf("var(--space-4)"), "--space-4");
  assert.equal(tokenOf(" var( --color-text , #111 ) !important"), "--color-text");
  assert.equal(tokenOf("var(--a, rgb(1 2 3))"), "--a");
  assert.equal(tokenOf("calc(var(--a) * 2)"), null);
  assert.equal(tokenOf("var(--a) var(--b)"), null);
  assert.equal(tokenOf("16px"), null);
  assert.equal(tokenLabel("--text-heading", [{name: "--text-heading", path: "text.heading"}]), "text.heading");
  assert.equal(tokenLabel("--local"), "local");
});

test("출처: @media·이 요소·함께 쓰는 규칙·물려받음·없음을 가른다", () => {
  const rule = (selector, media = []) => ({selector, media});
  assert.equal(
      sourceOf({rule: rule(".a", ["@media (min-width: 768px)"]), own: true, count: 1}, {name: "width"}).kind, "media");
  assert.equal(sourceOf({rule: rule(".hero h1"), own: true, count: 1}, {name: "font-size"}).kind, "own");
  const shared = sourceOf({rule: rule(".card h3"), own: false, count: 3}, {name: "margin-top"});
  assert.equal(shared.kind, "shared");
  assert.match(shared.tip, /3곳/);
  assert.equal(sourceOf(null, {name: "color", inheritedSame: true}).kind, "inherited");
  assert.equal(sourceOf(null, {name: "width", inheritedSame: true}).kind, "none", "물려받지 않는 속성");
  assert.equal(sourceOf(null, {name: "color", inheritedSame: false}).kind, "none");
  assert.deepEqual(
      SECTIONS.map(s => s.id),
      ["layout", "spacing", "size", "position", "type", "background", "border", "effects", "css"]);
});

test("인스턴스 덮어쓰기: 변형은 빼고 세며, 되돌리면 변형은 남기고 글자는 고를 수 있다", () => {
  const master = readMaster(
      `<body><button class="btn" data-webd-master="button" data-webd-variants="size: sm|lg"><span data-webd-slot="label">버튼</span></button></body>`);
  const own = instanceHtml(master, {
    attrs: [{name: "data-size", value: "lg"}, {name: "class", value: "btn cta"}, {name: "title", value: "가입"}],
    slots: {label: "시작"}
  });
  assert.deepEqual(
      instanceOverrides(master, own),
      [{kind: "class", name: "cta"}, {kind: "attr", name: "title"}, {kind: "slot", name: "label"}]);
  assert.deepEqual(instanceOverrides(master, instanceHtml(master)), []);
  assert.equal(
      resetInstance(master, own, {keepText: true}),
      `<button data-webd-component="button" class="btn" data-size="lg"><span data-webd-slot="label">시작</span></button>`);
  const all = resetInstance(master, own);
  assert.deepEqual(instanceOverrides(master, all), [], "전부 되돌리면 마스터와 같다(변형 고르기만 남는다)");
  assert.match(all, /data-size="lg"/);
});

const CSS = `
:root { --gap: 12px; }
body { margin: 0; font-family: system-ui; }
.hero { padding: 24px; }
.hero h1 { margin: 0; font-size: 40px; }
.card h3 { margin: 0 0 8px; }
`;

test(
    "시각 섹션: 토큰 버튼으로 값을 토큰으로, 칩에서 연결 끊기, 출처 점으로 지우기, 간격 상자로 적기, 함께 쓰는 규칙 알림",
    {skip: !findBrowser(), timeout: 90000}, async t => {
      const {page, pick, css, key, until} = await openEditor(t, {
        styles: CSS,
        body:
            `<section class="hero"><h1>제목</h1></section><div class="card"><h3>가</h3></div><div class="card"><h3>나</h3></div>`,
        ready: ".hero h1"
      });
      const frameStyle = (selector, property) => page.evaluate(([selector, property]) => {
        const node = document.querySelector("#frame").contentDocument.querySelector(selector);
        return getComputedStyle(node).getPropertyValue(property);
      }, [selector, property]);
      const row = property => `[data-prop="${property}"]`;
      await pick(".hero h1");
      await until(() => document.querySelector("[data-prop=\"font-size\"]"));
      assert.match(
          await page.evaluate(() => document.querySelector(".sp-target").textContent), /\.hero h1.*쓰는 곳 1/);
      assert.equal(
          await page.evaluate(sel => document.querySelector(sel + " .sp-dot").dataset.src, row("font-size")), "own");
      // 값 칸에서 "="를 누르면 토큰 메뉴(문서 :root 변수는 프로젝트 토큰이 아니라 후보가 없다 → 메뉴 없이 글자로)
      // 값 적기: 입력 → 바뀜, 되돌리기 한 칸
      await page.evaluate(sel => {
        const input = document.querySelector(sel + " .sp-input");
        input.value = "var(--gap)";
        input.dispatchEvent(new Event("change"));
      }, row("font-size"));
      await until(sel => document.querySelector(sel + " .sp-chip-name"), row("font-size"));
      assert.equal(await frameStyle(".hero h1", "font-size"), "12px");
      assert.match(await css(), /\.hero h1 \{ margin: 0; font-size: var\(--gap\); \}/);
      // 칩에서 연결 끊기 → 풀린 값
      await page.evaluate(sel => document.querySelector(sel + " .sp-chip .ui-icon-quiet").click(), row("font-size"));
      await until(sel => document.querySelector(sel + " .sp-input")?.value === "12px", row("font-size"));
      // 출처 점을 누르면 선언을 지운다
      await page.evaluate(sel => document.querySelector(sel + " button.sp-dot").click(), row("font-size"));
      await until(sel => document.querySelector(sel + " .sp-input")?.value === "", row("font-size"));
      assert.doesNotMatch(await css(), /\.hero h1 \{[^}]*font-size/);
      // 되돌리기 한 칸 = 지우기 전(12px)
      await page.evaluate(() => document.activeElement?.blur());
      await key("z", {modifiers: CTRL});
      await until(
          () =>
              getComputedStyle(document.querySelector("#frame").contentDocument.querySelector(".hero h1")).fontSize ===
              "12px");
      // 간격 상자: 숫자만 넣으면 px
      await page.evaluate(() => {
        const input = document.querySelector(".sp-box [aria-label=\"margin-bottom\"]");
        input.value = "20";
        input.dispatchEvent(new Event("change"));
      });
      await delay(200);
      assert.equal(await frameStyle(".hero h1", "margin-bottom"), "20px");
      // 함께 쓰는 규칙: 클래스·id 없는 h3는 정한 규칙(.card h3)에 적고 몇 곳이 바뀌는지 알린다
      await pick(".card h3");
      await until(() => /\.card h3.*쓰는 곳 2/.test(document.querySelector(".sp-target")?.textContent));
      assert.equal(
          await page.evaluate(
              () => document.querySelector(".sp-box [aria-label=\"margin-bottom\"]").className.includes("is-shared")),
          true);
      await page.evaluate(() => {
        const input = document.querySelector(".sp-box [aria-label=\"margin-bottom\"]");
        input.value = "4";
        input.dispatchEvent(new Event("change"));
      });
      await until(() => /2곳에 함께/.test(document.body.textContent));
      assert.equal(await frameStyle(".card:last-child h3", "margin-bottom"), "4px");
      // 섹션 열림은 기억한다
      await page.evaluate(() => { document.querySelector("[data-section=\"type\"]").open = false; });
      await delay(100);
      await pick(".hero h1");
      await until(() => document.querySelector("[data-section=\"type\"]"));
      assert.equal(await page.evaluate(() => document.querySelector("[data-section=\"type\"]").open), false);
    });
