// 프로젝트 토큰과 문서: 편집기에는 토큰 블록을 뺀 HTML을 주고, 저장할 때 프로젝트 토큰 블록을 넣는다.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {
  effectiveTokens,
  layerCss,
  shadowedTokens,
  stripTokenBlock,
  withTokenBlock
} from "../skills/webd-library/features/tokens/token-block.mjs";
import {start} from "../skills/webd-library/scripts/studio-entry.mjs";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";
import {connect, findBrowser, launch} from "./helpers/browser.mjs";

const CLI = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
const red = {
  colorSpace: "srgb",
  components: [1, 0, 0]
};
const blue = {
  colorSpace: "srgb",
  components: [0, 0, 1]
};
const PAGE = "<!doctype html><html><head><meta charset=\"utf-8\"><style>button{background:var(--color-brand)}</style>" +
    "</head><body><button>확인</button></body></html>";

test("토큰 블록: 넣고 빼면 원문 그대로, head가 없으면 만든다, 빈 글이면 넣지 않는다", () => {
  const css = layerCss(":root {\n  --a: 1;\n}\n");
  assert.equal(css, "@layer webd-tokens {\n  :root {\n    --a: 1;\n  }\n}\n");
  const html = withTokenBlock(PAGE, css);
  assert.ok(html.startsWith("<!doctype html><html><head><style data-webd-tokens>@layer webd-tokens"));
  assert.deepEqual(stripTokenBlock(html), {html: PAGE, css});
  assert.equal(withTokenBlock(html, css), html);
  assert.equal(
      withTokenBlock("<html><body></body></html>", css),
      `<html><head><style data-webd-tokens>${css}</style>\n</head><body></body></html>`);
  assert.equal(withTokenBlock(html, ""), PAGE);
  assert.equal(layerCss(""), "");
});

test("토큰 블록: 프로젝트 밖·토큰 파일 없음·파일 깨짐이면 저장된 블록을 유지한다", () => {
  assert.deepEqual(
      effectiveTokens(null, "old"), {css: "old", stored: "old", project: false, kept: false, problems: []});
  assert.equal(effectiveTokens({files: [], css: "", problems: []}, "old").css, "old");
  const broken = effectiveTokens({files: ["a"], css: ":root{}", problems: [{path: "", code: "bad-value"}]}, "old");
  assert.equal(broken.css, "old");
  assert.equal(broken.kept, true);
  const fine = effectiveTokens({files: ["a"], css: ":root {\n}\n", problems: [{path: "x", code: "cycle"}]}, "old");
  assert.equal(fine.css, layerCss(":root {\n}\n"));
});

async function project(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-tokdoc-"));
  const home = join(root, "home");
  const {createProject} = await studioModule("scripts/project.mjs");
  const {root: folder} = createProject(join(root, "Site"), {home});
  const tokens = join(folder, "tokens");
  mkdirSync(tokens, {recursive: true});
  const setBrand = color => writeFileSync(
      join(tokens, "base.tokens.json"), JSON.stringify({color: {brand: {$type: "color", $value: color}}}));
  setBrand(red);
  const server = start({home});
  t.after(async () => {
    await server.close();
    rmSync(root, {recursive: true, force: true});
  });
  async function open(path) {
    const url = new URL(await server.link(path));
    const id = url.pathname.split("/").at(-1);
    const call = async (action = "", body) => {
      const response = await fetch(new URL("/api/" + id + action, url), {
        headers: {"x-webd-token": url.searchParams.get("t"), "content-type": "application/json"},
        method: body === undefined ? "GET" : "POST",
        body: JSON.stringify(body)
      });
      return {status: response.status, ...await response.json()};
    };
    const preview = await (await fetch(new URL(`/lib/${id}/component.html`, url), {
                      headers: {"x-webd-token": url.searchParams.get("t")}
                    })).text();
    return {call, preview, initial: await call()};
  }
  const html = file => {
    const r = spawnSync(
        process.execPath, [CLI, "html", file, "--json"],
        {encoding: "utf8", env: {...process.env, WEBD_HOME: home}});
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout).html;
  };
  return {root, folder, setBrand, open, html};
}

test("문서: 저장하면 프로젝트 토큰 블록이 들어가고, 편집기와 미리보기에는 빠진 채로 간다", async t => {
  const {root, folder, setBrand, open, html} = await project(t);
  const page = join(folder, "버튼.html");
  writeFileSync(page, PAGE);
  const first = await open(page);
  assert.equal(first.initial.html, PAGE);
  assert.match(first.initial.tokens.css, /@layer webd-tokens \{\n {2}:root \{\n {4}--color-brand: #ff0000;/);
  assert.equal(first.initial.tokens.stored, "");
  const saved = await first.call("/save", {html: PAGE, baseHash: first.initial.hash, mode: "new"});
  assert.equal(saved.status, 200, saved.error);
  assert.equal(saved.html, PAGE);
  assert.equal(saved.tokens.stored, saved.tokens.css);
  const doc = join(folder, "버튼.jwebd");
  const raw = html(doc);
  assert.equal(raw, withTokenBlock(PAGE, first.initial.tokens.css));

  // 다시 열면 블록이 빠진 원문과 같은 토큰. 토큰을 바꾸면 저장된 블록과 달라진다.
  const again = await open(doc);
  assert.equal(again.initial.html, PAGE);
  assert.equal(again.preview, PAGE);
  assert.equal(again.initial.tokens.css, again.initial.tokens.stored);
  setBrand(blue);
  const changed = await again.call("/tokens");
  assert.match(changed.css, /--color-brand: #0000ff/);
  assert.notEqual(changed.css, changed.stored);

  // 미리보기에 붙이는 토큰은 CLI tokens css와 같은 계산이다(S4).
  const cli = spawnSync(
      process.execPath, [CLI, "tokens", "css", folder, "--json"],
      {encoding: "utf8", env: {...process.env, WEBD_HOME: join(root, "home")}});
  assert.equal(layerCss(JSON.parse(cli.stdout).css), changed.css);

  // 토큰 JSON이 깨져도 문서는 저장된 블록으로 열린다(F4).
  writeFileSync(join(folder, "tokens", "base.tokens.json"), "{깨짐");
  const broken = await again.call("/tokens");
  assert.equal(broken.kept, true);
  assert.equal(broken.css, broken.stored);
  setBrand(blue);

  // 프로젝트 밖으로 복사한 문서는 저장된 블록을 그대로 쓴다.
  const outside = join(root, "밖.jwebd");
  copyFileSync(doc, outside);
  const alone = await open(outside);
  assert.equal(alone.initial.tokens.project, false);
  assert.match(alone.initial.tokens.css, /#ff0000/);
});

test("문서: 문서 자체 CSS가 토큰을 다시 정의하면 편집기 응답과 tokens check가 알려 준다", async t => {
  const {root, folder, open} = await project(t);
  const page = join(folder, "덮어씀.html");
  writeFileSync(page, PAGE.replace("<style>", "<style>:root{--color-brand:#123456; /* --ignored: 1 */}"));
  const {initial} = await open(page);
  assert.deepEqual(initial.tokens.shadowed, ["--color-brand"]);
  assert.deepEqual(shadowedTokens(PAGE, initial.tokens.css), []);
  const env = {...process.env, WEBD_HOME: join(root, "home")};
  const made = spawnSync(process.execPath, [CLI, "new", page, join(folder, "덮어씀.jwebd"), "--json"], {env});
  assert.equal(made.status, 0, String(made.stderr));
  const check = spawnSync(process.execPath, [CLI, "tokens", "check", folder, "--json"], {encoding: "utf8", env});
  assert.equal(check.status, 0, check.stderr);
  assert.deepEqual(JSON.parse(check.stdout).shadowed, [{path: join("덮어씀.jwebd"), names: ["--color-brand"]}]);
});

test("문서: 저장한 HTML을 단독으로 열어도 토큰 값이 걸리고, 문서 자체 :root 값이 이긴다", {timeout: 60000}, async t => {
  if (!findBrowser()) return t.skip("브라우저 없음");
  const dir = mkdtempSync(join(tmpdir(), "webd-tokpx-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const css = layerCss(":root {\n  --color-brand: #ff0000;\n  --gap: 12px;\n}\n");
  const own = PAGE.replace("<style>", "<style>:root{--gap:3px}");
  writeFileSync(join(dir, "a.html"), withTokenBlock(own, css));
  const browser = await launch(findBrowser());
  t.after(() => browser.close());
  const page = await connect(browser.port);
  t.after(() => page.close());
  await page.send("Page.enable");
  await page.send("Page.navigate", {url: pathToFileURL(join(dir, "a.html")).href});
  let result;
  for (let i = 0; i < 100 && !result?.bg; i++) {
    await delay(50);
    result =
        await page.evaluate(() => document.querySelector("button") && ({
                                    bg: getComputedStyle(document.querySelector("button")).backgroundColor,
                                    gap: getComputedStyle(document.documentElement).getPropertyValue("--gap").trim()
                                  }));
  }
  assert.deepEqual(result, {bg: "rgb(255, 0, 0)", gap: "3px"});
  assert.deepEqual(readdirSync(dir), ["a.html"]);
});
