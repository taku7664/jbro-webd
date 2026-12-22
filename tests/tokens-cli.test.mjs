// 토큰 CLI: 프로젝트의 WebD/tokens를 공용 해석기로 읽어 show·css·check 결과와 종료 코드를 낸다.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";

const CLI = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
const white = {
  colorSpace: "srgb",
  components: [1, 1, 1]
};

async function project(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-tokens-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const {createProject} = await studioModule("scripts/project.mjs");
  const home = join(root, "home");
  const {root: folder} = createProject(join(root, "Site"), {home});
  const env = {...process.env, WEBD_HOME: home};
  const run = (args, code = 0) => {
    const r = spawnSync(process.execPath, [CLI, "tokens", ...args, "--json"], {encoding: "utf8", env});
    assert.equal(r.status, code, r.stderr);
    return JSON.parse(r.stdout || r.stderr);
  };
  return {folder, run};
}

test("tokens: 토큰 폴더가 없으면 빈 결과, 있으면 show·css가 같은 해석을 쓴다", async t => {
  const {folder, run} = await project(t);
  assert.equal(run(["css", folder]).css, "");
  assert.deepEqual(run(["check", folder]).problems, []);
  const dir = join(folder, "tokens");
  mkdirSync(dir, {recursive: true});
  writeFileSync(
      join(dir, "base.tokens.json"),
      JSON.stringify({color: {$type: "color", bg: {$value: white}, surface: {$value: "{color.bg}"}}}));
  const shown = run(["show", folder]);
  assert.deepEqual(shown.modes, ["light"]);
  assert.deepEqual(shown.tokens.map(t => [t.path, t.aliasOf]), [["color.bg", null], ["color.surface", "color.bg"]]);
  assert.equal(
      run(["css", folder]).css, ":root {\n  --color-bg: #ffffff;\n  --color-surface: #ffffff;\n}\n");
  run(["show", folder, "--mode", "dark"], 3);
});

test("tokens check: 문제가 있으면 종료 코드 2와 문제 목록, 프로젝트 밖은 3", async t => {
  const {folder, run} = await project(t);
  const dir = join(folder, "tokens");
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, "base.tokens.json"), JSON.stringify({a: {$type: "color", $value: "{b}"}}));
  assert.deepEqual(run(["check", folder], 2).problems.map(p => [p.path, p.code]), [["a", "missing-ref"]]);
  run(["check", tmpdir()], 3);
  run(["bogus", folder], 1);
});

test("tokens init: 시작 토큰을 만들고 라이트·다크 대비를 맞추며, 이미 있으면 덮어쓰지 않는다", async t => {
  const {folder, run} = await project(t);
  const made = run(["init", folder, "--seed", "#1f4d3a"]);
  assert.deepEqual(made.files.sort(), [
    "color-dark.tokens.json", "color-light.tokens.json", "primitives.tokens.json", "semantic.tokens.json",
    "webd.resolver.json"
  ]);
  assert.deepEqual(run(["check", folder]).problems, []);
  const {contrast} = await studioModule("tools/tokens/palette.mjs");
  for (const mode of ["light", "dark"]) {
    const value = path => run(["show", folder, "--mode", mode]).tokens.find(token => token.path === path).value.hex;
    assert.ok(contrast(value("color.text"), value("color.bg")) >= 7, mode + " 본문");
    assert.ok(contrast(value("color.on-action"), value("color.action")) >= 4.5, mode + " 버튼");
  }
  assert.match(run(["css", folder]).css, /:root\[data-theme="dark"\]/);
  assert.match(run(["init", folder], 2).error, /이미 토큰 파일/);
});

test(
    "새 문서는 처음부터 토큰 블록을 담고, tokens sync는 바뀐 문서만 바꿔 이전 내용을 버전으로 남긴다, dry-run은 그대로",
    async t => {
      const {folder, run} = await project(t);
      run(["init", folder]);
      const page = join(folder, "버튼.html");
      writeFileSync(
          page,
          "<!doctype html><html><head><style>b{color:var(--color-text)}</style></head><body><b>a</b></body></html>");
      const env = {...process.env, WEBD_HOME: join(folder, "..", "home")};
      const cli = (...args) => {
        const r = spawnSync(process.execPath, [CLI, ...args, "--json"], {encoding: "utf8", env});
        assert.equal(r.status, 0, r.stderr);
        return JSON.parse(r.stdout);
      };
      const doc = cli("new", page, join(folder, "버튼.jwebd")).path;
      const html = () => cli("html", doc).html;
      // 만들 때 프로젝트 토큰 블록을 넣어 처음 열어도 "토큰 바뀜"이 뜨지 않는다
      assert.match(html(), /^<!doctype html><html><head><style data-webd-tokens>@layer webd-tokens/);
      assert.equal(run(["sync", folder]).changed.length, 0);
      // 프로젝트 밖 문서는 그대로 만든다
      const outside = cli("new", page, join(folder, "..", "밖.jwebd")).path;
      assert.doesNotMatch(cli("html", outside).html, /data-webd-tokens/);

      const dir = join(folder, "tokens");
      const light = JSON.parse(readFileSync(join(dir, "color-light.tokens.json"), "utf8"));
      light.palette.neutral["12"].$value = {colorSpace: "srgb", components: [0, 0, 0]};
      writeFileSync(join(dir, "color-light.tokens.json"), JSON.stringify(light));
      const before = readFileSync(doc);
      const preview = run(["sync", folder, "--dry-run"]);
      assert.deepEqual(preview.changed, [join("버튼.jwebd")]);
      assert.ok(readFileSync(doc).equals(before));
      run(["sync", folder]);
      assert.match(html(), /--color-text: #000000/);
      assert.equal(cli("versions", "list", doc).total, 2);

      writeFileSync(join(dir, "semantic.tokens.json"), "{깨짐");
      const after = readFileSync(doc);
      assert.match(run(["sync", folder], 2).error, /토큰 파일을 읽지 못해/);
      assert.ok(readFileSync(doc).equals(after));
    });
