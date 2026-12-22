// 계층에서 줄을 끌어 순서와 부모 바꾸기: 실제 마우스 입력(CDP)으로 놓이는 자리와 바뀐 HTML을 확인한다.
// 실행: node --test tests/tree-drag.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {findBrowser} from "./helpers/browser.mjs";
import {openEditor} from "./helpers/open-editor.mjs";

const BODY = `
  <section class="a">
    <b class="a1">1</b>
    <b class="a2">2</b>
  </section>
  <section class="b">
    <b class="b1">3</b>
  </section>
  <p class="text">글</p>
  <div class="empty"></div>
  <img class="pic" alt="">
  <svg class="art" viewBox="0 0 4 4"><rect class="dot" width="4" height="4"/></svg>
`;

async function openTree(t, {body = BODY, ready = ".dot"} = {}) {
  const editor = await openEditor(t, {styles: "b { display: block; }", body, ready});
  const {page, mouse, press, release} = editor;
  /** 그 클래스 요소의 줄. at: 줄 안의 높이(0 위 ~ 1 아래) */
  const rowAt = (name, at = 0.5) => page.evaluate(([name, at]) => {
    const pick = [...document.querySelectorAll("#tree .tree-pick")].find(
        pick => pick.querySelector(".tree-name").textContent.endsWith(name));
    const r = pick.closest(".tree-row").getBoundingClientRect();
    return {x: r.left + r.width / 2, y: r.top + r.height * at};
  }, [name, at]);
  const click = async (name, modifiers = 0) => {
    const at = await rowAt(name);
    await mouse("mouseMoved", at, 0);
    await press(at, modifiers);
    await release(at, modifiers);
    await delay(60);
  };
  const drag = async (name, target, at, {drop = true, wait = 0} = {}) => {
    const from = await rowAt(name), to = typeof target === "string" ? await rowAt(target, at) : target;
    await mouse("mouseMoved", from, 0);
    await press(from);
    await mouse("mouseMoved", {x: from.x + 6, y: from.y}, 1);
    await mouse("mouseMoved", to, 1);
    await delay(wait);
    const mark = await page.evaluate(() => {
      const item = document.querySelector("#tree [data-drop]");
      return item && `${item.dataset.drop} ${item.querySelector(".tree-name").textContent}`;
    });
    if (drop) await release(to);
    await delay(80);
    return {mark, release: () => release(to)};
  };
  /** 본문 구조를 "a(a1 a2) b(b1)" 꼴로 */
  const shape = () => page.evaluate(() => {
    const walk = node => [...node.children]
                             .map(child => child.classList[0] + (child.children.length ? `(${walk(child)})` : ""))
                             .join(" ");
    return walk(document.querySelector("#frame").contentDocument.body);
  });
  const html = () => page.evaluate(() => document.querySelector("#frame").contentDocument.body.innerHTML);
  const selected = () => page.evaluate(
      () => [...document.querySelectorAll("#tree [aria-selected=true]")].map(
          item => item.querySelector(".tree-name").textContent));
  return {...editor, rowAt, click, drag, shape, html, selected, undo: () => editor.click("#undo")};
}
const START = "a(a1 a2) b(b1) text empty pic art(dot)";

test("줄을 끌면 순서와 부모가 바뀌고 되돌리기 한 칸이다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const {page, rowAt, click, drag, shape, html, selected, undo} = await openTree(t);
  const before = await html();
  assert.equal(await shape(), START);

  assert.equal((await drag(".a2", ".a1", 0.1)).mark, "before b.a1");
  assert.equal(await shape(), "a(a2 a1) b(b1) text empty pic art(dot)");
  assert.match(
      await html(), /<section class="a">\n {4}<b class="a2">2<\/b>\n {4}<b class="a1">1<\/b>\n {2}<\/section>/);
  assert.deepEqual(await selected(), ["b.a2"]);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "b.a2");
  await undo();
  assert.equal(await html(), before);

  // 펼친 줄의 아래쪽은 첫 자식 자리, 가운데는 마지막 자식 자리다.
  assert.equal((await drag(".a1", ".b", 0.9)).mark, "first section.b");
  assert.equal(await shape(), "a(a2) b(a1 b1) text empty pic art(dot)");
  assert.equal((await drag(".a2", ".b", 0.5)).mark, "inside section.b");
  assert.equal(await shape(), "a b(a1 b1 a2) text empty pic art(dot)");
  await undo();
  await undo();

  // 빈 요소 안에 넣으면 들여쓰기를 만들고, 마지막 줄 아래에 놓으면 본문 끝으로 간다.
  await drag(".a1", ".empty", 0.5);
  assert.match(await html(), /<div class="empty">\n {4}<b class="a1">1<\/b>\n {2}<\/div>/);
  const last = await rowAt(".dot");
  assert.equal((await drag(".a2", {x: last.x, y: last.y + 60})).mark, "inside body");
  assert.equal(await shape(), "a b(b1) text empty(a1) pic art(dot) a2");
  await undo();
  await undo();
  assert.equal(await html(), before);

  // 여럿을 고르고 하나를 끌면 함께 옮기고 문서 순서를 지킨다.
  await click(".b1");
  await click(".a1", 2);
  await drag(".b1", ".text", 0.9);
  assert.equal(await shape(), "a(a2) b text a1 b1 empty pic art(dot)");
  assert.deepEqual(await selected(), ["b.a1", "b.b1"]);
});

test("넣을 수 없는 자리와 취소한 끌기는 아무것도 바꾸지 않는다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const {page, click, drag, shape, html, selected, key, until} = await openTree(t);
  const before = await html();
  await click(".text");

  assert.equal((await drag(".a", ".a1", 0.5)).mark, null, "자기 안");
  assert.equal((await drag(".a1", ".pic", 0.4)).mark, "before img.pic", "img 안에는 넣지 않는다");
  assert.equal(await shape(), "a(a2) b(b1) text empty a1 pic art(dot)");
  await page.evaluate(() => document.querySelector("#undo").click());
  await click(".text");

  for (const [name, target] of [[".b", ".text"], [".dot", ".empty"], [".a1", ".art"]]) {
    await drag(name, target, 0.5);
    await until(() => document.body.innerText.includes("이 자리에는 넣을 수 없어요"));
    assert.equal(await html(), before, `${name} → ${target}`);
  }
  assert.deepEqual(await selected(), ["p.text"], "끌기만 해서는 선택이 바뀌지 않는다");

  const held = await drag(".a1", ".b", 0.5, {drop: false});
  assert.equal(held.mark, "inside section.b");
  await key("Escape");
  assert.equal(await page.evaluate(() => document.querySelector("#tree [data-drop], #tree [data-dragging]")), null);
  await held.release();
  await delay(80);
  assert.equal(await html(), before);
  assert.deepEqual(await selected(), ["p.text"]);

  // 접힌 줄에 머물면 펼쳐진다. 끌지 않고 누르면 전처럼 선택된다.
  await page.evaluate(
      () => [...document.querySelectorAll("#tree .tree-item")]
                .find(item => item.ariaLabel === "section.b")
                .querySelector(".tree-toggle")
                .click());
  await drag(".a1", ".b", 0.5, {wait: 900});
  assert.equal(await shape(), "a(a2) b(b1 a1) text empty pic art(dot)");
  assert.equal(
      await page.evaluate(
          () => [...document.querySelectorAll("#tree .tree-item")]
                    .find(item => item.ariaLabel === "section.b")
                    .ariaExpanded),
      "true");
  await click(".b1");
  assert.deepEqual(await selected(), ["b.b1"]);
});

test("옮기지 않은 글자·공백·주석은 그대로 둔다", {skip: !findBrowser(), timeout: 90000}, async t => {
  const line = "<span class=\"l\">왼쪽</span> <span class=\"m\">가운데</span>오른쪽";
  const {page, drag, html, undo} = await openTree(t, {
    body: `\n<p class="line">${line}</p>\n<div class="note">\n  <!-- 안내 -->\n</div>\n<div class="end"></div>\n`,
    ready: ".end"
  });
  const before = await html();
  await drag(".l", ".m", 0.1);
  assert.equal(await html(), before, "이미 그 자리면 글자도 움직이지 않는다");

  await drag(".m", ".note", 0.5);
  const moved = await html();
  assert.match(moved, /<p class="line"><span class="l">왼쪽<\/span> 오른쪽<\/p>/);
  assert.match(moved, /<div class="note">\n {2}<!-- 안내 -->\n {2}<span class="m">가운데<\/span>\n<\/div>/);
  assert.equal(await page.evaluate(() => document.querySelector("#undo").disabled), false);
  await undo();
  assert.equal(await html(), before);
});
