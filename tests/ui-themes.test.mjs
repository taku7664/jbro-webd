import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL, fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { save } from "../skills/webd-library/scripts/library.mjs";
import { startLibrary } from "../skills/webd-library/scripts/editor-server.mjs";
import { UI_THEMES } from "../skills/webd-library/editor/ui-themes.mjs";
import { findBrowser, launch, connect } from "../skills/webd/scripts/render-check.mjs";

const cliFile = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
function fixture(t) {
  const lib = mkdtempSync(join(tmpdir(), "library-themes-"));
  t.after(() => rmSync(lib, { recursive: true, force: true }));
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [cliFile, "theme", ...args, "--lib", lib], { encoding: "utf8" }));
  return { lib, cli };
}

test("테마 CLI와 서버가 라이브러리 설정을 공유하고 잘못된 입력을 거절한다", async t => {
  const { lib, cli } = fixture(t);
  assert.deepEqual(cli("show"), { theme: "system" });
  assert.equal(new Set(cli("list").map(item => item.id)).size, 9);
  cli("set", "rose");
  const server = await startLibrary({ lib }); t.after(() => server.close());
  const endpoint = new URL("/preferences/theme", server.url);
  assert.equal((await fetch(endpoint)).status, 403);
  endpoint.search = new URL(server.url).search;
  assert.deepEqual(await (await fetch(endpoint)).json(), { theme: "rose" });
  const post = theme => fetch(endpoint, { method: "POST", body: JSON.stringify({ theme }) });
  assert.equal((await post("unknown")).status, 400);
  assert.equal(cli("show").theme, "rose");
  assert.equal((await post("forest")).status, 200);
  assert.equal(cli("show").theme, "forest");
});

test("목록과 편집기에서 8종 미리보기·취소·공유, 모바일과 파일 목록의 선택 유지", { skip: !findBrowser(), timeout: 90000 }, async t => {
  const { lib, cli } = fixture(t);
  const file = join(lib, "sample.html");
  writeFileSync(file, process.env.THEME_EXAMPLE ? readFileSync(process.env.THEME_EXAMPLE) :
    '<!doctype html><html><head><style>body{background:#fff}button{color:#123456}@media(prefers-color-scheme:dark){button{color:#fedcba}}</style></head><body><button>원본</button></body></html>');
  const { dir } = save(lib, { file, id: "sample", name: "별의 문장" });
  const original = readFileSync(join(dir, "component.html"), "utf8");
  const server = await startLibrary({ lib }); t.after(() => server.close());
  const browser = await launch(findBrowser()); t.after(() => browser.close());
  const page = await connect(browser.port); t.after(() => page.close());
  const wait = async fn => {
    for (let i = 0; i < 150; i++) { if (await page.evaluate(fn)) return; await delay(80); }
    throw Error("화면 대기 시간 초과 " + fn);
  };
  const navigate = async url => {
    await page.send("Page.navigate", { url });
    await wait(() => document.querySelector("#menubar .mb-top"));
  };
  const open = () => page.evaluate(() => {
    [...document.querySelectorAll(".mb-top")].find(b => b.textContent === "보기").click();
    [...document.querySelectorAll(".mb-item")].find(b => b.textContent.includes("화면 테마")).click();
  });
  const select = id => page.evaluate(id => document.querySelector('.ui-theme-picker input[value="' + id + '"]').click(), id);
  const submit = async () => {
    await page.evaluate(() => document.querySelector(".ui-theme-picker [type=submit]").click());
    await wait(() => !document.querySelector(".ui-theme-picker"));
  };
  const metrics = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const screenshot = async name => {
    if (!process.env.THEME_CAPTURE) return;
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(process.env.THEME_CAPTURE + "-" + name + ".png", Buffer.from(data, "base64"));
  };
  await metrics(1280, 800);
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await navigate(server.url);
  const checkMenuKeys = () => page.evaluate(() => {
    const menu = document.querySelector('.mb-menu');
    const items = [...menu.querySelectorAll('.mb-item:not(:disabled)')];
    if (!items.length || !menu.contains(document.activeElement)) return false;
    for (const [key, target] of [["End", items.at(-1)], ["Home", items[0]]]) {
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles:true, cancelable:true}));
      if (document.activeElement !== target) return false;
    }
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape", bubbles:true}));
    return !menu.isConnected;
  });
  await page.evaluate(() => {
    document.querySelector(".card-more").click();
    [...document.querySelectorAll(".detail-actions button")].find(b => b.textContent === "폴더로 옮기기").click();
  });
  assert.equal(await checkMenuKeys(), true);
  assert.equal(await page.evaluate(() => document.activeElement.matches(".card-more")), true);
  await open();
  const backgrounds = new Set();
  for (const theme of UI_THEMES) {
    await select(theme.id);
    const style = await page.evaluate(() => ({
      scheme: getComputedStyle(document.documentElement).colorScheme,
      bg: getComputedStyle(document.body).backgroundColor,
    }));
    assert.equal(style.scheme, theme.scheme, theme.id);
    backgrounds.add(style.bg);
  }
  assert.equal(backgrounds.size, 8);
  await page.evaluate(() => document.querySelector(".ui-theme-picker [type=button]").click());
  await wait(() => document.documentElement.dataset.uiTheme === "system");
  await open(); await select("midnight"); await screenshot("gallery"); await submit();
  assert.equal(cli("show").theme, "midnight");
  const buttonStyle = selector => page.evaluate(sel => {
    const style = getComputedStyle(document.querySelector(sel));
    return ["min-height","border-radius","padding","gap","font-size","color","background-color"]
      .map(property => style.getPropertyValue(property));
  }, selector);
  const galleryPrimary = await buttonStyle("#atlas-export");
  await navigate(server.editUrl("sample"));
  await wait(() => document.querySelector("#frame")?.contentDocument?.querySelector("button"));
  assert.equal(await page.evaluate(() => document.documentElement.dataset.uiTheme), "midnight");
  assert.deepEqual(await buttonStyle("#save"), galleryPrimary, "목록과 편집기의 주요 버튼 규격과 테마");
  const previewColor = () => page.evaluate(() => {
    const doc = document.querySelector("#frame").contentDocument;
    return doc.defaultView.getComputedStyle(doc.querySelector("button")).color;
  });
  await page.evaluate(() => {
    const pick = document.querySelector(".tree-item .tree-pick");
    pick.parentElement.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true, clientX:40,clientY:140}));
  });
  assert.equal(await checkMenuKeys(), true);
  const before = await previewColor();
  if (!process.env.THEME_EXAMPLE) assert.equal(before, "rgb(18, 52, 86)");
  await open(); await select("sage"); await submit();
  assert.equal(await previewColor(), before);
  await screenshot("editor");
  await metrics(390, 844);
  await open(); await select("plum"); await screenshot("mobile");
  assert.ok(await page.evaluate(() => {
    const p = document.querySelector(".ui-theme-picker"), r = p.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && p.scrollWidth === p.clientWidth;
  }));
  await submit();
  assert.equal(readFileSync(join(dir, "component.html"), "utf8"), original);
  const index = pathToFileURL(join(lib, "index.html")).href;
  await navigate(index); await open(); await select("rose"); await submit();
  await navigate(index);
  await wait(() => document.documentElement.dataset.uiTheme === "rose");
  assert.equal(cli("show").theme, "plum");
});
