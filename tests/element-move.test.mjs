// 캔버스에서 고른 요소 옮기기·크기 조절: 값 계산과 실제 마우스 입력(CDP)으로 바뀐 CSS를 확인한다.
// 실행: node --test tests/element-move.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {findBrowser} from "./helpers/browser.mjs";
import {shiftLength, shiftTranslate, applyEdits} from "../skills/webd-library/ui/element-css.mjs";
import {CTRL, SHIFT, openEditor as openPage} from "./helpers/open-editor.mjs";

test("shiftLength: px은 숫자를 바꾸고 그 밖의 단위와 토큰은 calc()로 거리만 더한다", () => {
  assert.equal(shiftLength("12px", 5), "17px");
  assert.equal(shiftLength("0", -3), "-3px");
  assert.equal(shiftLength("-4px", 4), "0");
  assert.equal(shiftLength("10.5px", 2), "12.5px");
  assert.equal(shiftLength("50%", 12), "calc(50% + 12px)");
  assert.equal(shiftLength("var(--gap)", -8), "calc(var(--gap) - 8px)");
  assert.equal(shiftLength("calc(50% + 12px)", -20), "calc(50% - 8px)");
  assert.equal(shiftLength("calc(50% + 12px)", -12), "50%");
  assert.equal(shiftLength("calc(var(--gap) - 8px)", 8), "var(--gap)");
  assert.equal(shiftLength("calc(50% * 2 + 4px)", -4), "calc(50% * 2)");
  assert.equal(shiftLength("calc(2 * (1em + 4px))", 3), "calc(calc(2 * (1em + 4px)) + 3px)");
  assert.equal(shiftLength("50%", 0), "50%");
});

test("shiftTranslate: 없던 축은 0에서 시작하고 괄호 안 공백에서 나누지 않는다", () => {
  assert.equal(shiftTranslate("none", {x: 3, y: -2}), "3px -2px");
  assert.equal(shiftTranslate("10px", {x: 1, y: 2}), "11px 2px");
  assert.equal(shiftTranslate("calc(-50% + 4px) 5px", {x: 6, y: 0}), "calc(-50% + 10px) 5px");
});

test("applyEdits: 원문은 바꾼 자리만 고치고 inset이 덮으면 그 뒤에 적는다", () => {
  const css = ".a {\n  left: 1px; /* 그대로 */\n}\n.b { left: 1px; inset: 0 }";
  const next = applyEdits([css], [
    {block: 0, rule: 0, name: "left", value: "9px"}, {block: 0, rule: 1, name: "left", value: "5px"},
    {block: 0, selector: ".c", decls: [["left", "2px"], ["top", "3px"]]}
  ]);
  // 줄바꿈으로 끝난 CSS에는 빈 줄을 더하지 않는다.
  const added = applyEdits([".a {}\n  "], [{block: 0, selector: ".c", decls: [["left", "2px"]]}]);
  assert.equal(added[0], ".a {}\n  .c {\n  left: 2px;\n}\n");
  assert.equal(
      next[0],
      ".a {\n  left: 9px; /* 그대로 */\n}\n.b { left: 1px; inset: 0; left: 5px; }\n.c {\n  left: 2px;\n  top: 3px;\n}\n");
});

const CSS = `
body { margin: 0; width: 600px; height: 400px; position: relative; background: #223; --edge: 30px; }
.btn { position: absolute; width: 80px; height: 30px; transition: all .3s; }
.a { left: 20px; top: 20px; }
.a:active { top: 22px; }
.r { right: var(--edge); top: 20px; }
.fill { position: absolute; inset: 300px 400px 20px 20px; background: #446; }
.same { position: absolute; left: 50%; top: 80px; width: 40px; height: 20px; background: #88a; }
.row { position: absolute; left: 20px; top: 120px; display: flex; gap: 10px; }
.row i { width: 40px; height: 30px; background: #a88; }
.half { position: absolute; left: 300px; top: 160px; width: 200px; height: 100px; transform: scale(.5); transform-origin: 0 0; background: #353; }
.in { position: absolute; left: 20px; top: 20px; width: 80px; height: 60px; background: #6a6; }
svg { position: absolute; left: 440px; top: 260px; width: 100px; height: 100px; }
.float { position: absolute; left: 300px; top: 330px; width: 40px; height: 30px; background: #f80; animation: go 4s infinite; }
@keyframes go { from { left: 300px; } to { left: 310px; } }
`;
const BODY = `<button class="btn a"><b>A</b></button><button class="btn r">R</button><div class="fill"></div>
<div class="same"></div><div class="same two" style="top: 110px"></div>
<div class="row"><i class="one"></i><i class="next"></i></div>
<div class="half"><div class="in"></div></div>
<svg viewBox="0 0 10 10"><rect class="dot" x="2" y="2" width="4" height="4" fill="#fff"/></svg>
<div class="float"></div>`;

const openEditor = (t, options = {}) => openPage(t, {styles: CSS, body: BODY, ready: ".float", ...options});

const near = (actual, expected, message) =>
    assert.ok(Math.abs(actual - expected) <= 1, `${message}: ${actual} ≠ ${expected}`);
function assertMoved(before, after, dx, dy, name) {
  near(after.x - before.x, dx, name + " 가로");
  near(after.y - before.y, dy, name + " 세로");
  near(after.w, before.w, name + " 너비");
  near(after.h, before.h, name + " 높이");
}

test(
    "고른 요소를 끌면 그 요소만 옮기고 배치 방식에 맞는 CSS를 적는다", {skip: !findBrowser(), timeout: 90000},
    async t => {
      const {page, locate, pick, drag, css, attribute, click, key, until} = await openEditor(t);
      async function move(selector, dx, dy, options) {
        const before = await locate(selector);
        await pick(selector);
        const {during} = await drag(selector, dx, dy, options);
        const after = await locate(selector);
        near(after.x, during.x, selector + " 뗀 뒤 가로");
        near(after.y, during.y, selector + " 뗀 뒤 세로");
        return {before, after};
      }

      // 고르지 않은 요소에서 끌면 지금처럼 사각형 선택이고 위치는 그대로다.
      const first = await locate(".a");
      await drag(".a", 60, 40);
      assertMoved(first, await locate(".a"), 0, 0, "고르기 전");

      // 1. absolute: 전용 규칙의 값만 바뀌고 눌림 상태의 위치도 따라온다. 안쪽 글자를 잡아도 고른 버튼이 움직인다.
      await page.evaluate(
          () => [...document.querySelectorAll("#tree .tree-item")]
                    .find(item => item.ariaLabel === "button.btn.a")
                    .querySelector(".tree-pick")
                    .click());
      await drag(".a b", 60, 40);
      assertMoved(first, await locate(".a"), 60, 40, ".a");
      assert.match(await css(), /\.a \{ left: 80px; top: 60px; \}\n\.a:active \{ top: 62px; \}/);
      assert.equal(await attribute(".a"), null);
      // 되돌리기 한 칸, 다시 실행 한 칸
      await click("#undo");
      await until(() => document.querySelector("#blocks textarea").value.includes(".a { left: 20px; top: 20px; }"));
      await click("#redo");
      await until(() => document.querySelector("#blocks textarea").value.includes(".a { left: 80px; top: 60px; }"));

      // 2. right로 놓인 요소는 right를 고치고 토큰을 남긴다.
      const right = await move(".r", -50, 10);
      assertMoved(right.before, right.after, -50, 10, ".r");
      assert.match(await css(), /\.r \{ right: calc\(var\(--edge\) \+ 50px\); top: 30px; \}/);

      // 3. 네 변으로 늘린 요소는 크기가 그대로다.
      const fill = await move(".fill", 30, -40);
      assertMoved(fill.before, fill.after, 30, -40, ".fill");

      // 4. 일반 배치: relative로 옮기고 옆 요소와 부모는 그대로다.
      const sibling = await locate(".next"), row = await locate(".row");
      const flow = await move(".one", 15, 25);
      assertMoved(flow.before, flow.after, 15, 25, ".one");
      assert.deepEqual([await locate(".next"), await locate(".row")], [sibling, row]);
      assert.match(await css(), /\.one \{\n {2}position: relative;\n {2}left: 15px;\n {2}top: 25px;\n\}/);

      // 5. 함께 쓰는 규칙은 그대로 두고, 전용 선택자가 없으면 style 속성에 적는다.
      const other = await locate(".two");
      const shared = await move(".same", 40, 12);
      assertMoved(shared.before, shared.after, 40, 12, ".same");
      assert.deepEqual(await locate(".two"), other);
      assert.equal(await attribute(".same"), "left: calc(50% + 40px); top: 92px;");
      assert.match(await css(), /\.same \{ position: absolute; left: 50%; top: 80px;/);

      // 6. 축소된 부모 안과 SVG 안에서도 커서를 따라간다.
      const scaled = await move(".in", 30, 20);
      assertMoved(scaled.before, scaled.after, 30, 20, ".in");
      assert.match(await css(), /\.in \{ position: absolute; left: 80px; top: 60px;/);
      const dot = await move(".dot", 25, -15);
      assertMoved(dot.before, dot.after, 25, -15, ".dot");
      assert.match(await css(), /\.dot \{\n {2}translate: 2\.5px -1\.5px;\n\}/);

      // 7. 끄는 중 Shift는 한 축으로만, Esc는 원래 자리로.
      const straight = await move(".fill", 50, 12, {held: SHIFT | CTRL});
      assertMoved(straight.before, straight.after, 50, 0, "Shift");
      const text = await css(), start = await locate(".fill");
      const held = await drag(".fill", 20, 20, {drop: false});
      near(held.during.x - start.x, 20, "끄는 중");
      await key("Escape");
      await held.release();
      await delay(80);
      assert.deepEqual(await locate(".fill"), start);
      assert.equal(await css(), text);

      // 8. 여럿을 고르면 함께 옮기고 선택이 남는다.
      const a = await locate(".a"), two = await locate(".two");
      await page.evaluate(() => {
        const rows = [...document.querySelectorAll("#tree .tree-item")];
        const press = (name, ctrlKey) => rows.find(item => item.ariaLabel === name)
                                             .querySelector(".tree-pick")
                                             .dispatchEvent(new MouseEvent("click", {bubbles: true, ctrlKey}));
        press("button.btn.a", false);
        press("div.same.two", true);
      });
      await drag(".a", 10, 20);
      assertMoved(a, await locate(".a"), 10, 20, "여럿 .a");
      assertMoved(two, await locate(".two"), 10, 20, "여럿 .two");
      assert.equal(await page.evaluate(() => document.querySelectorAll("#tree [aria-selected=\"true\"]").length), 2);

      // 9. 위치가 키프레임에 묶인 요소는 바꾸지 않고 이유를 알린다.
      const locked = await css();
      await pick(".float");
      await drag(".float", 20, -20);
      assert.equal(await css(), locked);
      assert.equal(await attribute(".float"), null);
      assert.ok(await page.evaluate(() => document.body.innerText.includes("애니메이션이 위치를 정해서")));
    });

const LAYOUT_CSS = `
body { margin: 0; width: 800px; height: 600px; background: #223; }
.box { position: absolute; left: 100px; top: 100px; width: 120px; height: 80px; background: #a64; }
.near { position: absolute; left: 400px; top: 300px; width: 100px; height: 50px; background: #48a; }
.mid { position: absolute; left: 50%; top: 450px; width: 100px; height: 60px; transform: translateX(-50%); background: #6a4; }
.wide { position: absolute; left: 20px; right: 600px; top: 520px; height: 60px; background: #884; }
.max { position: absolute; left: 560px; top: 60px; width: 100px; max-width: 130px; height: 60px; background: #a4a; }
.bar { position: absolute; left: 20px; top: 20px; width: 400px; display: flex; }
.bar i { height: 50px; background: #999; }
.grow { flex: 1; }
.side { width: 100px; }
.tiny { position: absolute; left: 700px; top: 300px; width: 8px; height: 8px; background: #fff; }
`;
const LAYOUT_BODY = `<div class="box"></div><div class="near"></div><div class="mid"></div><div class="wide"></div>
<div class="max"></div><div class="bar"><i class="grow"></i><i class="side"></i></div><div class="tiny"></div>`;

test("끌면 정렬선에 붙고 Ctrl을 누르면 붙지 않는다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const {page, locate, pick, drag} = await openEditor(t, {styles: LAYOUT_CSS, body: LAYOUT_BODY, ready: ".tiny"});
  const guides = () => page.evaluate(
      () => [...document.querySelectorAll(".ui-snap-line")].map(
          line => line.dataset.axis + ":" +
              Math.round(parseFloat(line.dataset.axis === "x" ? line.style.left : line.style.top))));
  await pick(".box");
  // .near의 왼쪽(400)·아래(350)에서 3px씩 모자라게 끈다.
  const held = await drag(".box", 297, 247, {held: 0, drop: false});
  assert.deepEqual([held.during.x, held.during.y], [400, 350]);
  const shown = await guides();
  assert.ok(shown.includes("x:400") && shown.includes("y:350"), shown.join(" "));
  await held.release();
  await delay(80);
  assert.deepEqual(await guides(), []);
  const snapped = await locate(".box");
  assert.deepEqual([snapped.x, snapped.y], [400, 350]);
  await drag(".box", 8, 8, {held: CTRL});
  const free = await locate(".box");
  assert.ok(Math.abs(free.x - 408) <= 1 && Math.abs(free.y - 358) <= 1, JSON.stringify(free));
});

test(
    "방향키는 1px, Shift는 10px 옮기고 누르고 있는 동안은 되돌리기 한 칸이다", {skip: !findBrowser(), timeout: 90000},
    async t => {
      const {page, locate, pick, css, click, key, until} =
          await openEditor(t, {styles: LAYOUT_CSS, body: LAYOUT_BODY, ready: ".tiny"});
      // 트리에서 고르면 방향키는 트리 이동이다.
      await page.evaluate(
          () => [...document.querySelectorAll("#tree .tree-item")]
                    .find(item => item.ariaLabel === "div.box")
                    .querySelector(".tree-pick")
                    .focus());
      await key("ArrowRight");
      assert.equal((await locate(".box")).x, 100);
      await pick(".box");
      await key("ArrowRight", {times: 5});
      await key("ArrowUp", {modifiers: SHIFT});
      const moved = await locate(".box");
      assert.deepEqual([moved.x, moved.y], [105, 90]);
      assert.match(await css(), /\.box \{ position: absolute; left: 105px; top: 90px;/);
      await click("#undo");
      await until(() => document.querySelector("#blocks textarea").value.includes("left: 105px; top: 100px;"));
      await click("#undo");
      await until(() => document.querySelector("#blocks textarea").value.includes("left: 100px; top: 100px;"));
    });

test("손잡이를 끌면 반대쪽 변을 두고 크기만 바꾼다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const {page, locate, pick, drag, css, gripsAre, key} =
      await openEditor(t, {styles: LAYOUT_CSS, body: LAYOUT_BODY, ready: ".tiny"});
  const edges = async selector => {
    const {x, y, w, h} = await locate(selector);
    return [x, y, x + w, y + h].map(Math.round);
  };
  const resize = async (selector, grip, dx, dy, options) => {
    await drag(selector, dx, dy, {grip, ...options});
    return edges(selector);
  };
  const close = (actual, expected, message) =>
      actual.forEach((value, i) => near(value, expected[i], message + " " + i));

  await pick(".box");
  await gripsAre(["e", "n", "ne", "nw", "s", "se", "sw", "w"]);
  close(await resize(".box", "se", 30, 20), [100, 100, 250, 200], "오른쪽 아래");
  close(await resize(".box", "nw", -20, -10), [80, 90, 250, 200], "왼쪽 위");
  // 아주 작게 끌어도 뒤집히지 않는다.
  close(await resize(".box", "w", 400, 0), [249, 90, 250, 200], "최소 크기");
  close(await resize(".box", "se", 99, 0), [249, 90, 349, 200], "다시 늘리기");
  // Shift: 100×110 비율 그대로
  const ratio = await resize(".box", "se", 100, 0, {held: SHIFT | CTRL});
  close(ratio, [249, 90, 449, 310], "비율");

  // transform으로 가운데를 맞춘 요소도 왼쪽이 제자리다.
  await pick(".mid");
  const mid = await edges(".mid");
  close(await resize(".mid", "e", 40, 0), [mid[0], mid[1], mid[2] + 40, mid[3]], "가운데 맞춤");
  assert.match(await css(), /\.mid \{ position: absolute; left: calc\(50% \+ 20px\);/);

  // 양쪽으로 늘린 요소는 너비를 새로 적지 않는다.
  await pick(".wide");
  const wide = await edges(".wide");
  close(await resize(".wide", "e", 50, 0), [wide[0], wide[1], wide[2] + 50, wide[3]], "양쪽 고정");
  assert.match(await css(), /\.wide \{ position: absolute; left: 20px; right: 550px; top: 520px; height: 60px;/);

  // 최대 너비에 걸리면 거기서 멈추고 자리는 밀리지 않는다. 다음에 줄일 때 바로 따라온다.
  await pick(".max");
  close(await resize(".max", "w", -80, 0), [530, 60, 660, 120], "최대 너비");
  close(await resize(".max", "w", 30, 0), [560, 60, 660, 120], "최대에서 줄이기");

  // 일반 배치는 오른쪽·아래만. 남는 자리를 채우던 flex 항목은 고정 크기가 된다.
  await pick(".grow");
  await gripsAre(["e", "s", "se"]);
  close(await resize(".grow", "e", -100, 0), [20, 20, 220, 70], "flex 항목");
  assert.match(await css(), /\.grow \{ flex: none; width: 200px; \}/);

  // 작은 요소는 모서리 하나, 끄는 중 Esc는 원래 크기
  await pick(".tiny");
  await gripsAre(["se"]);
  const before = await css(), held = await drag(".tiny", 20, 20, {grip: "se", drop: false});
  near(held.during.w, 28, "끄는 중 너비");
  await key("Escape");
  await held.release();
  await delay(80);
  assert.equal((await locate(".tiny")).w, 8);
  assert.equal(await css(), before);

  // 여럿을 고르면 손잡이가 없다.
  await page.evaluate(
      () => [...document.querySelectorAll("#tree .tree-item")]
                .find(item => item.ariaLabel === "div.box")
                .querySelector(".tree-pick")
                .dispatchEvent(new MouseEvent("click", {bubbles: true, ctrlKey: true})));
  await delay(100);
  await gripsAre([]);
});

const FORCED_CSS = `
body { margin: 0; width: 800px; height: 600px; background: #223; }
.pin { position: absolute; left: 40px !important; top: 40px; width: 100px; height: 60px; background: #a64; }
.pin.low { left: 200px !important; top: 200px; }
.lock { position: absolute; left: 400px !important; top: 40px; width: 100px; height: 60px; background: #48a; }
.cap { position: absolute; left: 400px; top: 200px; width: 100px; max-width: 150px; height: 50px; background: #4a6; }
.cap:hover { left: 400px !important; }
.key { position: absolute; left: 40px; width: 60px; height: 40px; background: #884; }
.one { top: 300px; }
.two { top: 360px; }
.key:hover { left: 44px !important; top: 302px; }
.twin { position: absolute; left: 200px; top: 420px; width: 60px; height: 40px; background: #a4a; }
.twin:hover { left: 204px !important; }
`;
const FORCED_BODY = `<div class="pin" style="left: 60px !important"></div><div class="pin low"></div>
<div class="lock"></div><div class="lock"></div><div class="cap"></div><div class="key one"></div><div class="key two"></div><div class="twin"></div><div class="twin"></div>`;

test(
    "!important가 걸린 값은 !important로 적어 손을 떼도 튀지 않는다", {skip: !findBrowser(), timeout: 90000},
    async t => {
      const {locate, pick, drag, css, attribute, hoverLeft, leave, key} =
          await openEditor(t, {styles: FORCED_CSS, body: FORCED_BODY, ready: ".cap"});
      const stays = async (selector, dx, dy) => {
        await pick(selector);
        await leave();
        const before = await locate(selector), {during} = await drag(selector, dx, dy);
        await leave();
        const after = await locate(selector);
        assertMoved(before, after, dx, dy, selector);
        near(after.x, during.x, selector + " 손을 뗀 뒤");
      };
      // style 속성과 공용 규칙이 모두 !important
      await stays(".pin:not(.low)", 30, 0);
      assert.match(await attribute(".pin:not(.low)"), /left: 90px !important/);
      // 그 요소만의 규칙
      await stays(".low", 30, 10);
      assert.match(await css(), /\.pin\.low \{ left: 230px !important; top: 210px; \}/);
      // 공용 규칙만 !important이고 그 요소만 가리킬 선택자가 없으면 style 속성
      await stays(".lock + .lock", 20, 10);
      assert.match(await attribute(".lock + .lock"), /left: 420px !important; top: 50px/);
      assert.equal(await attribute(".lock"), null);
      // 호버 값의 !important도 남는다
      await stays(".cap", 10, 0);
      assert.match(await css(), /\.cap \{ position: absolute; left: 410px; top: 200px;/);
      assert.match(await css(), /\.cap:hover \{ left: 410px !important; \}/);
      // 그 요소만 가리킬 선택자가 없으면 호버 규칙의 !important까지 이기게 style 속성에 적는다.
      assert.equal(await hoverLeft(".twin + .twin"), 204);
      // 호버로 밀리던 4px은 남지 않고, 호버 여부와 상관없이 옮긴 자리에 있다.
      await pick(".twin + .twin");
      await drag(".twin + .twin", 80, 10);
      assert.equal((await locate(".twin + .twin")).x, 280);
      assert.equal(await hoverLeft(".twin + .twin"), 280);
      assert.match(await attribute(".twin + .twin"), /left: 280px !important/);
      assert.equal(await attribute(".twin"), null);
      // 함께 쓰는 호버 규칙은 두고 그 요소만의 호버 규칙을 더한다. 다시 옮기면 그 규칙을 고친다.
      for (const [left, top] of [[64, 312], [84, 322]]) {
        await stays(".one", 20, 10);
        const text = await css();
        assert.match(text, /\n\.key:hover \{ left: 44px !important; top: 302px; \}/);
        assert.equal(text.split(".key:hover.key.one {").length, 2);
        assert.ok(text.includes(`.key:hover.key.one {\n  left: ${left}px !important;\n  top: ${top}px;\n}`), text);
      }
      // 커서를 올려 둔 채 방향키로 옮겨도 기본 자리와 호버 자리를 함께 바꾼다.
      await pick(".cap");
      await key("ArrowRight");
      assert.match(await css(), /\.cap \{ position: absolute; left: 411px;/);
      assert.match(await css(), /\.cap:hover \{ left: 411px !important; \}/);
    });

test("비율을 지키며 늘리면 한 축이 한계에 닿을 때 함께 멈춘다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const {locate, pick, drag} = await openEditor(t, {styles: FORCED_CSS, body: FORCED_BODY, ready: ".cap"});
  const sizeAfter = async (dx, dy) => {
    await drag(".cap", dx, dy, {grip: "se", held: SHIFT | CTRL});
    const {x, y, w, h} = await locate(".cap");
    return [x, y, w, h].map(Math.round);
  };
  await pick(".cap");
  assert.deepEqual(await sizeAfter(120, 60), [400, 200, 150, 75]);
  // 줄일 때는 두 축 모두 1px 아래로 내려가지 않는다.
  const [, , w, h] = await sizeAfter(-400, -400);
  assert.ok(w >= 1 && h >= 1 && Math.abs(w / h - 2) <= 1, `${w}×${h}`);
});

test("정렬 버튼은 고른 요소를 맞추고 움직인 요소만 CSS에 적는다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const {page, locate, pick, css, click, until} =
      await openEditor(t, {styles: LAYOUT_CSS, body: LAYOUT_BODY, ready: ".tiny"});
  /** 누를 수 있는 버튼은 +, 꺼진 버튼은 -. 줄이 없으면 빈 글자 */
  const rowIs = expected => until(
      expected => [...document.querySelectorAll(".align-row button")]
                      .map(button => button.disabled ? "-" : "+")
                      .join("") === expected,
      expected);
  const align = async name => {
    await click(`.align-row [data-key="${name}"]`);
    await delay(80);
  };
  const before = await css();

  await pick(".box");
  await rowIs("");
  await pick(".near", CTRL);
  await rowIs("++++++--");
  await pick(".mid", CTRL);
  await rowIs("++++++++");

  await align("align-left");
  for (const selector of [".box", ".near", ".mid"])
    near((await locate(selector)).x, 100, selector + " 왼쪽");
  const aligned = await css();
  assert.match(aligned, /\.box \{ position: absolute; left: 100px; top: 100px;/);
  assert.match(aligned, /\.near \{ position: absolute; left: 100px; top: 300px;/);
  assert.match(aligned, /\.mid \{ position: absolute; left: calc\(50% - 450px\); top: 450px;/);
  await rowIs("++++++++");
  // 여럿을 옮겨도 되돌리기 한 칸이고 선택은 그대로다.
  await click("#undo");
  await until(() => document.querySelector("#blocks textarea").value.includes("left: 400px; top: 300px;"));
  assert.equal(await css(), before);

  // 위 100 ~ 아래 510에서 높이 80·50·60을 빼면 사이는 110씩
  await page.evaluate(() => document.querySelector(`.align-row [data-key="distribute-y"]`).focus());
  await align("distribute-y");
  // 누른 버튼에 포커스가 남아 키보드로 이어서 누를 수 있다.
  assert.equal(await page.evaluate(() => document.activeElement.dataset.key), "distribute-y");
  assert.deepEqual([(await locate(".box")).y, (await locate(".near")).y, (await locate(".mid")).y], [100, 290, 450]);

  // 줄에 맞춰 놓인 요소도 맞추고, 제자리인 요소에는 아무것도 적지 않는다.
  await pick(".grow");
  await pick(".side", CTRL);
  await align("align-right");
  const grow = await locate(".grow"), side = await locate(".side");
  assert.deepEqual([grow.x, side.x], [120, 320]);
  assert.match(await css(), /\.grow \{ flex: 1; position: relative; left: 100px; \}\n\.side \{ width: 100px; \}/);
});

test(
    "똑같이 나눌 수 없을 만큼 겹친 요소는 옮기지 않고 이유를 알린다", {skip: !findBrowser(), timeout: 90000},
    async t => {
      const styles = `body { margin: 0; width: 800px; height: 600px; background: #223; }
i { position: absolute; height: 40px; background: #a64; }
.big { left: 0; top: 100px; width: 200px; }
.one { left: 20px; top: 200px; width: 10px; }
.two { left: 100px; top: 300px; width: 10px; }`;
      const body = `<i class="big"></i><i class="one"></i><i class="two"></i>`;
      const {page, pick, css, click, until} = await openEditor(t, {styles, body, ready: ".two"});
      const before = await css();
      await pick(".big");
      await pick(".one", CTRL);
      await pick(".two", CTRL);
      await until(() => document.querySelectorAll(".align-row button:enabled").length === 8);
      await click(`.align-row [data-key="distribute-x"]`);
      await until(() => document.body.innerText.includes("간격을 똑같이 나눌 수 없어요"));
      assert.equal(await css(), before);
      const inline = () => [...document.querySelector("#frame").contentDocument.querySelectorAll("i")].map(
          node => node.getAttribute("style") ?? "");
      assert.deepEqual(await page.evaluate(inline), ["", "", ""]);
    });
