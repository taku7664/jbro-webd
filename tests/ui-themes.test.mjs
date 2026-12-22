import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {pathToFileURL, fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {save} from "../skills/webd-library/features/document/document-store.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {kitDir} from "../skills/webd-library/scripts/studio-link.mjs";
const {UI_THEMES} = await import(pathToFileURL(join(kitDir(), "ui-themes.mjs")).href);
import {findBrowser, launch, connect} from "./helpers/browser.mjs";
import {cleanups} from "./helpers/cleanup.mjs";

const cliFile = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
// 화면 테마는 셸 설정 하나(WEBD_HOME/settings.json)다. 시험마다 임시 폴더를 써서 실제 ~/.jbro-studio를 건드리지 않는다.
function fixture(t) {
  const lib = mkdtempSync(join(tmpdir(), "library-themes-"));
  const home = mkdtempSync(join(tmpdir(), "studio-home-"));
  const before = process.env.WEBD_HOME;
  process.env.WEBD_HOME = home;
  cleanups(t)(() => {
    if (before === undefined)
      delete process.env.WEBD_HOME;
    else
      process.env.WEBD_HOME = before;
    rmSync(lib, {recursive: true, force: true});
    rmSync(home, {recursive: true, force: true});
  });
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [cliFile, "theme", ...args], {encoding: "utf8"}));
  const create = html => {
    const file = join(lib, "sample.html");
    writeFileSync(file, html);
    return {file, dir: save(lib, {file, id: "sample", name: "별의 문장"}).dir};
  };
  return {lib, home, cli, create};
}

test("테마 CLI와 서버가 셸 설정을 공유하고 잘못된 입력을 거절한다", async t => {
  const {lib, cli, create} = fixture(t);
  create("<button>원본</button>");
  assert.deepEqual(cli("show"), {theme: "orbit"});
  assert.equal(new Set(cli("list").map(item => item.id)).size, 10);
  cli("set", "rose");
  const server = await startEditor({lib, id: "sample"});
  cleanups(t)(() => server.close());
  const endpoint = new URL("/preferences/theme", server.url);
  assert.equal((await fetch(endpoint)).status, 403);
  endpoint.search = new URL(server.url).search;
  assert.deepEqual(await (await fetch(endpoint)).json(), {theme: "rose"});
  const post = theme => fetch(endpoint, {method: "POST", body: JSON.stringify({theme})});
  assert.equal((await post("unknown")).status, 400);
  assert.equal(cli("show").theme, "rose");
  assert.equal((await post("forest")).status, 200);
  assert.equal(cli("show").theme, "forest");
});

test("편집기에서 9종 미리보기·취소·저장, 모바일에서도 원본 색은 그대로", {skip: !findBrowser(), timeout: 90000}, async t => {
  const {lib, cli, create} = fixture(t);
  const {dir} = create(
      process.env.THEME_EXAMPLE ?
          readFileSync(process.env.THEME_EXAMPLE) :
          "<!doctype html><html><head><style>body{background:#fff}button{color:#123456}@media(prefers-color-scheme:dark){button{color:#fedcba}}</style></head><body><button>원본</button></body></html>");
  const original = readFileSync(join(dir, "component.html"), "utf8");
  const defer = cleanups(t);
  const server = await startEditor({lib, id: "sample"});
  defer(() => server.close());
  const browser = await launch(findBrowser());
  defer(() => browser.close());
  const page = await connect(browser.port);
  defer(() => page.close());
  const wait = async fn => {
    for (let i = 0; i < 150; i++) {
      if (await page.evaluate(fn)) return;
      await delay(80);
    }
    throw Error("화면 대기 시간 초과 " + fn);
  };
  const navigate = async url => {
    await page.send("Page.navigate", {url});
    await wait(() => document.querySelector("#menubar .mb-top"));
  };
  const open = () => page.evaluate(() => {
    [...document.querySelectorAll(".mb-top")].find(b => b.textContent === "보기").click();
    [...document.querySelectorAll(".mb-item")].find(b => b.textContent.includes("화면 테마")).click();
  });
  const select = id =>
      page.evaluate(id => document.querySelector(".ui-theme-picker input[value=\"" + id + "\"]").click(), id);
  const submit = async () => {
    await page.evaluate(() => document.querySelector(".ui-theme-picker [type=submit]").click());
    await wait(() => !document.querySelector(".ui-theme-picker"));
  };
  const metrics = (width, height) =>
      page.send("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: false});
  const screenshot = async name => {
    if (!process.env.THEME_CAPTURE) return;
    const {data} = await page.send("Page.captureScreenshot", {format: "png"});
    writeFileSync(process.env.THEME_CAPTURE + "-" + name + ".png", Buffer.from(data, "base64"));
  };
  await metrics(1280, 800);
  await page.send("Emulation.setEmulatedMedia", {features: [{name: "prefers-color-scheme", value: "light"}]});
  await navigate(server.url);
  await wait(() => document.querySelector("#frame")?.contentDocument?.querySelector("button"));
  const checkMenuKeys = () => page.evaluate(() => {
    const menu = document.querySelector(".mb-menu");
    const items = [...menu.querySelectorAll(".mb-item:not(:disabled)")];
    if (!items.length || !menu.contains(document.activeElement)) return false;
    for (const [key, target] of [["End", items.at(-1)], ["Home", items[0]]]) {
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}));
      if (document.activeElement !== target) return false;
    }
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
    return !menu.isConnected;
  });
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
  assert.equal(backgrounds.size, 9);
  await page.evaluate(() => document.querySelector(".ui-theme-picker [type=button]").click());
  await wait(() => document.documentElement.dataset.uiTheme === "orbit");
  await open();
  await select("midnight");
  await submit();
  assert.equal(cli("show").theme, "midnight");
  await navigate(server.url);
  await wait(() => document.querySelector("#frame")?.contentDocument?.querySelector("button"));
  assert.equal(await page.evaluate(() => document.documentElement.dataset.uiTheme), "midnight");
  assert.equal(
      await page.evaluate(() => {
        const b = document.querySelector("#save"), s = document.createElement("span");
        s.style.color = b.disabled ? "var(--line)" : "var(--accent)";
        document.body.append(s);
        const ok = getComputedStyle(b).backgroundColor === getComputedStyle(s).color;
        s.remove();
        return ok;
      }),
      true, "주요 버튼 배경은 상태별 토큰");
  await wait(() => !!document.querySelector("#tree.ui-tree .tree-children .tree-pick"));
  assert.deepEqual(
      await page.evaluate(() => {
        const root = document.querySelector("#tree");
        const first = () => root.querySelector(".tree-item");
        const press = key => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true}));
        first().querySelector(".tree-pick").focus();
        press("ArrowLeft");
        const closed = first().ariaExpanded === "false" && !root.querySelector(".tree-children");
        press("ArrowRight");
        press("ArrowRight");
        const child = first().querySelector(".tree-children .tree-pick");
        return [
          closed, child === document.activeElement,
          getComputedStyle(child.closest(".tree-children")).paddingInlineStart, child.closest(".tree-row").offsetHeight
        ];
      }),
      [true, true, "16px", 28], "공용 트리는 다시 그린 뒤에도 키보드 초점과 행 간격을 유지한다");
  const previewColor = () => page.evaluate(() => {
    const doc = document.querySelector("#frame").contentDocument;
    return doc.defaultView.getComputedStyle(doc.querySelector("button")).color;
  });
  await page.evaluate(() => {
    const pick = document.querySelector(".tree-item .tree-pick");
    pick.parentElement.dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, clientX: 40, clientY: 140}));
  });
  assert.equal(await checkMenuKeys(), true);
  const before = await previewColor();
  if (!process.env.THEME_EXAMPLE) assert.equal(before, "rgb(18, 52, 86)");
  await open();
  await select("sage");
  await submit();
  assert.equal(await previewColor(), before);
  await screenshot("editor");
  await metrics(390, 844);
  await open();
  await select("plum");
  await screenshot("mobile");
  assert.ok(await page.evaluate(() => {
    const p = document.querySelector(".ui-theme-picker"), r = p.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && p.scrollWidth === p.clientWidth;
  }));
  await submit();
  assert.equal(readFileSync(join(dir, "component.html"), "utf8"), original);
});

test("화면 테마는 설정 하나: CLI로 바꾸면 홈과 편집기가 따른다", async t => {
  const {home, cli, create} = fixture(t);
  cli("set", "forest");
  const {start} = await import("../skills/webd-library/scripts/studio-entry.mjs");
  const tool = start();
  cleanups(t)(() => tool.close());
  const url = await tool.link(create("<button>원본</button>").file);
  const {startHome} = await import("../skills/webd-library/scripts/home-server.mjs");
  const lib = join(home, "라이브러리");
  mkdirSync(lib, {recursive: true});
  const homeServer = await startHome({lib});
  cleanups(t)(() => homeServer.close());
  const tag = async address => (await (await fetch(address)).text()).match(/<html[^>]*>/)[0];
  assert.equal(await tag(url), "<html lang=\"ko\" data-ui-theme=\"forest\">");
  assert.equal(await tag(homeServer.url), "<html lang=\"ko\" data-ui-theme=\"forest\">");
  cli("set", "plum");
  assert.equal(await tag(url), "<html lang=\"ko\" data-ui-theme=\"plum\">");
  assert.equal(await tag(homeServer.url), "<html lang=\"ko\" data-ui-theme=\"plum\">");
  assert.equal(JSON.parse(readFileSync(join(home, "settings.json"), "utf8")).theme, "plum");
  const kitCss = new URL("/kit/theme.css", url);
  kitCss.search = new URL(url).search;
  const res = await fetch(kitCss);
  assert.equal(res.status, 200, "공용 UI는 vendor 폴더에서 내준다");
  assert.equal(await res.text(), readFileSync(join(kitDir(), "theme.css"), "utf8"));
});
