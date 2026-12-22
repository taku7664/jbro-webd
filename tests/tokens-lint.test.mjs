// 토큰 밖 값: 결함 주입 표본(하드코딩 20개 = 같은 값 10·가까운 값 5·토큰 없음 5, 허용 값 10개)을 편집기와 CLI가
// 같은 계산(ui/hardcode.mjs + 공용 tools/tokens/lint.mjs)으로 찾고, fix --exact는 같은 값만 바꾼다.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {loadProjectTokens, tokenChoices} from "../skills/webd-library/features/tokens/project-tokens.mjs";
import {stripTokenBlock} from "../skills/webd-library/features/tokens/token-block.mjs";
import {styleBlocks} from "../skills/webd-library/ui/css-model.mjs";
import {findHardcoded, replaceHardcoded, tokenPathFor} from "../skills/webd-library/ui/hardcode.mjs";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";

const CLI = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
const rgb = hex => ({colorSpace: "srgb", components: [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)});
const px = value => ({value, unit: "px"});
const TOKENS = {
  color: {
    $type: "color",
    blue: {600: {$value: rgb("#2f6feb")}},
    gray: {100: {$value: rgb("#f4f4f5")}, 900: {$value: rgb("#18181b")}},
    action: {$value: "{color.blue.600}"}
  },
  space: {$type: "dimension", 2: {$value: px(8)}, 3: {$value: px(12)}, 4: {$value: px(16)}},
  radius: {$type: "dimension", md: {$value: px(6)}},
  font: {
    size: {$type: "dimension", sm: {$value: px(14)}, lg: {$value: px(20)}},
    weight: {$type: "fontWeight", strong: {$value: 600}}
  },
  leading: {$type: "number", body: {$value: 1.5}},
  duration: {$type: "duration", fast: {$value: {value: 200, unit: "ms"}}}
};
// 같은 값 10
const EXACT = `.a{color:#2f6feb;background:#F4F4F5;border-color:rgb(24, 24, 27);padding:8px 16px;gap:0.75rem;
border-radius:6px;font-size:20px;line-height:1.5;font-weight:600}`;
// 가까운 값 5, 토큰 없음 5
const NEAR = `.b{margin-top:15px;color:#2f6fea;font-size:13.5px;line-height:1.52;transition-duration:205ms}`;
const NONE = `.c{width:320px;color:#ff00aa;z-index:10;opacity:.3;letter-spacing:2px}`;
// 허용 값 10과 보지 않는 값(calc·var 안, 끈 선언, 키워드, 사용자 정의 속성)
const ALLOWED = `.d{color:currentColor;background:transparent;margin:0 auto;width:100%;border:none;font-size:inherit;
line-height:initial;z-index:unset;opacity:revert;
max-width:calc(100% - 16px);padding:var(--space-9, 8px);/* color: #123456; */display:flex;border-style:solid;--x:#ff0000}`;
const SAMPLE = [EXACT, NEAR, NONE, ALLOWED].join("\n");

async function project(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-toklint-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const {createProject} = await studioModule("scripts/project.mjs");
  const home = join(root, "home");
  const {root: folder} = createProject(join(root, "Site"), {home});
  mkdirSync(join(folder, "tokens"), {recursive: true});
  writeFileSync(join(folder, "tokens", "base.tokens.json"), JSON.stringify(TOKENS));
  const env = {...process.env, WEBD_HOME: home};
  const cli = (args, code = 0) => {
    const r = spawnSync(process.execPath, [CLI, ...args, "--json"], {encoding: "utf8", env});
    assert.equal(r.status, code, r.stderr);
    return JSON.parse(r.stdout || r.stderr);
  };
  const html = join(folder, "표본.html");
  writeFileSync(
      html, `<!doctype html><html><head><style>${SAMPLE}</style></head><body><p class="a">a</p></body></html>`);
  const doc = cli(["new", html, join(folder, "표본.jwebd")]).path;
  return {folder, cli, doc};
}

test("토큰 밖 값: 표본의 하드코딩 20개를 모두 찾고 허용 값은 잡지 않으며, CLI와 같은 목록", async t => {
  const {folder, cli} = await project(t);
  const tokens = await tokenChoices(await loadProjectTokens(folder));
  const lint = await studioModule("tools/tokens/lint.mjs");
  const {lintValue} = lint;
  const found = findHardcoded([SAMPLE], tokens, lint);
  const pick = match => found.filter(f => f.match === match).map(f => `${f.property}:${f.text}`);
  assert.deepEqual(pick("exact"), [
    "color:#2f6feb", "background:#F4F4F5", "border-color:rgb(24, 24, 27)", "padding:8px", "padding:16px", "gap:0.75rem",
    "border-radius:6px", "font-size:20px", "line-height:1.5", "font-weight:600"
  ]);
  assert.deepEqual(
      pick("near"),
      ["margin-top:15px", "color:#2f6fea", "font-size:13.5px", "line-height:1.52", "transition-duration:205ms"]);
  assert.deepEqual(pick("none"), ["width:320px", "color:#ff00aa", "z-index:10", "opacity:.3", "letter-spacing:2px"]);
  assert.equal(found.filter(f => f.selector === ".d").length, 0);
  // 의미 토큰(별칭)이 먼저
  assert.deepEqual(found[0].candidates.map(c => c.name), ["--color-action", "--color-blue-600"]);
  // 간격 속성은 간격 토큰만: 15px는 --font-size-sm(14px)도 가깝지만 후보가 아니다
  assert.deepEqual(found.find(f => f.property === "margin-top").candidates.map(c => c.name), ["--space-4"]);
  // CLI도 같은 목록
  const report = cli(["tokens", "lint", folder], 2);
  assert.deepEqual(report.summary, {exact: 10, near: 5, none: 5});
  assert.deepEqual(
      report.documents[0].found.map(f => `${f.property}:${f.text}:${f.match}`),
      found.map(f => `${f.property}:${f.text}:${f.match}`));
  // 모드마다 값이 다른 토큰은 기본 모드에서 같아도 자동 교체 대상(같은 값)이 아니다
  const themed = [{name: "--color-bg", type: "color", css: "#ffffff", varies: true}];
  assert.deepEqual(
      lintValue("background", "#fff", themed).map(f => [f.match, f.candidates[0].varies]), [["near", true]]);
  // 알파가 다른 색은 같은 값이 아니다
  assert.deepEqual(lintValue("color", "rgba(47, 111, 235, .5)", tokens).map(f => f.match), ["none"]);
});

test("tokens fix --exact: 같은 값만 var()로 바꾸고, --dry-run은 그대로, 가까운 값은 남긴다", async t => {
  const {folder, cli, doc} = await project(t);
  const before = cli(["html", doc]).html;
  const dry = cli(["tokens", "fix", doc, "--exact", "--dry-run"]);
  assert.equal(dry.documents[0].replaced, 10);
  assert.equal(cli(["html", doc]).html, before);
  cli(["tokens", "fix", doc], 1);
  cli(["tokens", "fix", doc, "--exact"]);
  const after = cli(["html", doc]).html;
  assert.match(after, /\.a\{color:var\(--color-action\);background:var\(--color-gray-100\);/);
  assert.match(after, /padding:var\(--space-2\) var\(--space-4\);gap:var\(--space-3\);/);
  assert.match(after, /margin-top:15px;color:#2f6fea;/);
  assert.match(after, /\/\* color: #123456; \*\//);
  assert.deepEqual(cli(["tokens", "lint", doc], 2).summary, {exact: 0, near: 5, none: 5});
  // 편집기와 같은 교체 함수: 바꾼 원문을 되돌리면 바이트가 같다(되돌리기는 이전 원문을 그대로 쓴다)
  const lint = await studioModule("tools/tokens/lint.mjs");
  const tokens = await tokenChoices(await loadProjectTokens(folder));
  const styles = styleBlocks(stripTokenBlock(before).html);
  const exact = findHardcoded(styles, tokens, lint).filter(f => f.match === "exact");
  assert.equal(replaceHardcoded(styles, exact)[0], styleBlocks(stripTokenBlock(after).html)[0]);
  assert.ok(cli(["versions", "list", doc]).total >= 2);
});

test(
    "허용 값과 문서 :root 토큰: allow는 그 값을 빼고, adopt는 같은 값은 지우고 없는 것은 프로젝트로 옮긴다",
    async t => {
      const {folder, cli} = await project(t);
      cli(["tokens", "allow", folder, "width: 320px"]);
      const report = cli(["tokens", "lint", folder], 2);
      assert.deepEqual(report.allow, ["width: 320px"]);
      assert.equal(report.documents[0].found.some(f => f.text === "320px"), false);
      assert.deepEqual(report.summary, {exact: 10, near: 5, none: 4});
      // 경로: 있는 그룹 아래로
      assert.equal(tokenPathFor("--space-huge", ["space.2", "color.blue.600"]), "space.huge");
      assert.equal(tokenPathFor("--color-blue-700", ["space.2", "color.blue.600"]), "color.blue.700");
      assert.equal(tokenPathFor("--brand", ["space.2"]), "brand");

      const html = join(folder, "로컬.html");
      writeFileSync(html, `<!doctype html><html><head><style>:root {
  --space-4: 1rem;
  --space-huge: 40px;
  --brand: #ff00aa;
  --color-blue-600: #000000;
  --stack: var(--space-2);
}
@media (prefers-color-scheme: dark) { :root { --space-4: 16px; } }
p { margin: var(--space-huge); color: var(--brand); }</style></head><body><p>a</p></body></html>`);
      const doc = cli(["new", html, join(folder, "로컬.jwebd")]).path;
      const listed = cli(["tokens", "lint", doc], 2).documents[0].local;
      assert.deepEqual(listed.map(l => [l.name, l.kind, l.path]), [
        ["--space-4", "duplicate", "space.4"], ["--space-huge", "move", "space.huge"], ["--brand", "move", "brand"],
        ["--color-blue-600", "differs", "color.blue.600"]
      ]);
      const dry = cli(["tokens", "adopt", doc, "--dry-run"]);
      assert.equal(dry.documents[0].items.length, 3);
      assert.equal(cli(["tokens", "show", folder]).tokens.some(tk => tk.path === "space.huge"), false);
      cli(["tokens", "adopt", doc]);
      const shown = cli(["tokens", "show", folder]).tokens;
      assert.deepEqual(shown.find(tk => tk.path === "space.huge").value, {value: 40, unit: "px"});
      assert.equal(shown.find(tk => tk.path === "brand").type, "color");
      const after = cli(["html", doc]).html;
      assert.match(after, /:root \{\n  --color-blue-600: #000000;\n  --stack: var\(--space-2\);\n\}/);
      assert.match(after, /@media \(prefers-color-scheme: dark\) \{ :root \{ --space-4: 16px; \} \}/);
      assert.match(after, /p \{ margin: var\(--space-huge\); color: var\(--brand\); \}/);
      assert.deepEqual(cli(["tokens", "lint", doc], 0).documents[0].local.map(l => l.kind), ["differs"]);
    });
