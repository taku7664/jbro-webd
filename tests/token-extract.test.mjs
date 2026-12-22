// 토큰 뽑기: 비슷한 값 묶기·이름 붙이기, 이미지 색, 승인한 후보로 문서 바꾸기, CLI tokens extract.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";
import {extractFromStyles, replaceExtracted} from "../skills/webd-library/ui/token-extract.mjs";

const modules = {
  lint: await studioModule("tools/tokens/lint.mjs"),
  extract: await studioModule("tools/tokens/extract.mjs")
};
const CSS =
    `.card { padding: 16px; margin: 15px 0; color: #333; background: #fff; border: 1px solid #ddd; border-radius: 8px; width: 320px; }
.card h3 { color: #343434; font-size: 20px; margin: 0 0 1rem; }
.btn { background: #2f6feb; color: #fff; padding: 8px 16px; border-radius: 8px; transition: opacity 200ms; }`;

test("뽑기: 비슷한 값은 많이 쓴 값으로 묶고 용도로 이름을 붙인다. 배치 크기는 뽑지 않는다", () => {
  const {candidates, covered} = extractFromStyles([[CSS]], [], modules);
  const by = Object.fromEntries(candidates.map(c => [c.path, c]));
  assert.equal(covered, 0);
  assert.deepEqual(by["color.text"].members.map(m => m.value), ["#333333", "#343434"], "ΔE가 작은 색은 한 묶음");
  assert.equal(by["color.bg"].value, "#ffffff", "#fff는 배경 2번·글자 1번이라 배경");
  assert.deepEqual(by["space.16"].members.map(m => m.value).sort(), ["15px", "16px"], "±1px는 한 묶음, 1rem=16px");
  assert.equal(by["radius.8"].count, 2);
  assert.ok(by["font.size.20"] && by["color.border"] && by["color.bg-2"] && by["space.8"]);
  assert.ok(!candidates.some(c => c.value === "320px"), "너비는 토큰 후보가 아니다");
  const existing = [{name: "--color-ink", path: "color.ink", type: "color", css: "#333333"}];
  const again = extractFromStyles([[CSS]], existing, modules);
  assert.ok(
      again.covered === 1 && !again.candidates.some(c => c.members.some(m => m.value === "#333333")),
      "같은 값 토큰이 있으면 후보에서 빠진다");
  assert.ok(again.candidates.some(c => c.value === "#343434"), "가까운 값은 tokens fix가 바꾸지 않으므로 남는다");
});

test("바꾸기: 고른 후보의 묶음 값은 모두 var()로, 고르지 않은 값과 다른 용도의 같은 값은 그대로", () => {
  const {candidates} = extractFromStyles([[CSS]], [], modules);
  const chosen = candidates.filter(c => ["color.text", "space.16"].includes(c.path));
  const {styles: [out], count} = replaceExtracted([CSS], chosen, modules);
  assert.equal(count, 6);
  assert.match(out, /color: var\(--color-text\); background: #fff/);
  assert.match(out, /margin: var\(--space-16\) 0/);
  assert.match(out, /margin: 0 0 var\(--space-16\)/);
  assert.match(out, /padding: 8px var\(--space-16\)/);
  assert.match(out, /border-radius: 8px/, "고르지 않은 후보는 그대로");
  // 허용한 값(padding: 16px)은 후보를 셀 때처럼 바꿀 때도 남는다
  const allowed = replaceExtracted([CSS], chosen, modules, {allow: ["padding: 16px"]}).styles[0];
  assert.match(allowed, /\.card \{ padding: 16px; margin: var\(--space-16\) 0/);
});

test("이미지 색: 많은 색은 배경, 대비가 큰 색은 글자, 나머지는 강조", () => {
  const data = new Uint8Array(1000 * 4);
  for (let i = 0; i < 1000; i++)
    data.set([...(i < 700 ? [250, 250, 250] : i < 950 ? [20, 20, 30] : [47, 111, 235]), 255], i * 4);
  const colors = modules.extract.imageColors(data);
  assert.deepEqual(colors.map(c => c.value), ["#fafafa", "#14141e", "#2f6feb"]);
  const {candidates} = modules.extract.extractCandidates(modules.extract.imagePieces(colors));
  assert.deepEqual(candidates.map(c => c.path), ["color.text", "color.bg", "color.accent"]);
});

test("tokens extract CLI: 후보 보기, --only로 고른 후보만 더하고 문서를 새 버전으로 바꾼다", async t => {
  const dir = mkdtempSync(join(tmpdir(), "webd-extract-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const {createProject} = await studioModule("scripts/project.mjs");
  const home = join(dir, "home");
  const {root} = createProject(join(dir, "Site"), {home});
  const env = {...process.env, WEBD_HOME: home};
  const cli = (args, code = 0) => {
    const r = spawnSync(
        process.execPath, [fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url)), ...args, "--json"],
        {encoding: "utf8", env, windowsHide: true});
    assert.equal(r.status, code, r.stderr);
    return JSON.parse(code && !r.stdout ? r.stderr : r.stdout);
  };
  writeFileSync(
      join(dir, "a.html"),
      `<!doctype html><html><head><style>${CSS}</style></head><body><div class="card"></div></body></html>`);
  mkdirSync(root, {recursive: true});
  const doc = cli(["new", join(dir, "a.html"), join(root, "a.jwebd")]).path;
  const list = cli(["tokens", "extract", root]);
  assert.ok(list.candidates.some(c => c.path === "color.text"));
  const dry = cli(["tokens", "extract", root, "--apply", "--only", "color.text,space.16", "--dry-run"]);
  assert.equal(dry.documents[0].replaced, 6);
  assert.equal(readdirSync(root).includes("tokens"), false, "--dry-run은 토큰 파일을 만들지 않는다");
  cli(["tokens", "extract", root, "--apply", "--only", "color.text,space.16"]);
  const show = cli(["tokens", "show", root]);
  assert.deepEqual(show.tokens.map(t => t.path).sort(), ["color.text", "space.16"]);
  assert.deepEqual(
      show.files.map(f => f.split(/[\\/]/).pop()), ["extracted.tokens.json"], "토큰 파일이 없던 프로젝트는 새 파일");
  const html = cli(["html", doc]).html;
  assert.match(html, /color: var\(--color-text\)/);
  assert.match(html, /data-webd-tokens/, "토큰 블록이 함께 들어간다");
  cli(["tokens", "extract", root, "--apply", "--only", "nope"], 3);
  assert.equal(cli(["tokens", "extract", root]).candidates.some(c => c.path === "color.text"), false);
});
