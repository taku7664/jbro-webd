// 컴포넌트: 마스터 읽기, 인스턴스 갱신(인스턴스가 가진 것은 남김), 컴포넌트 블록, 프로젝트 CLI.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {
  componentCss,
  componentLibrary,
  componentRules,
  instanceHtml,
  parseVariants,
  readMaster,
  stripComponentBlock,
  syncInstances,
  withComponentBlock
} from "../skills/webd-library/ui/components.mjs";
import {parseElements} from "../skills/webd-library/ui/html-tree.mjs";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";

const page = (css, body) => `<!doctype html><html><head><style>${css}</style></head><body>\n${body}\n</body></html>`;
const BUTTON = page(
    "body{margin:0}\n.btn{padding:8px}\n.btn[data-size=lg]{padding:16px}",
    "<button class=\"btn\" data-webd-master=\"button\" data-webd-variants=\"size: sm|lg; intent: primary|neutral\"" +
        " data-size=\"sm\"><span data-webd-slot=\"label\">버튼</span></button>");
const CARD = page(
    ".card{border:1px solid}",
    "<article class=\"card\" data-webd-master=\"card\"><h3 data-webd-slot=\"title\">제목</h3>" +
        "<button data-webd-component=\"button\" class=\"btn\"><span data-webd-slot=\"label\">더 보기</span></button></article>");

test("html-tree: 빈 요소·raw 글·닫는 태그가 빠진 요소도 위치를 맞게 찾는다", () => {
  const html = "<div><p>a<p>b<img src=x><script>if (a<b) {}</script></div><br>";
  const root = parseElements(html);
  const [div, br] = root.children;
  assert.equal(div.tag, "div");
  assert.equal(html.slice(div.start, div.end), "<div><p>a<p>b<img src=x><script>if (a<b) {}</script></div>");
  assert.deepEqual(div.children.map(n => n.tag), ["p", "p"]);
  assert.deepEqual(div.children[1].children.map(n => n.tag), ["img", "script"]);
  assert.equal(br.tag, "br");
});

test("마스터: 변형 축·슬롯을 읽고 html·body·:root 규칙은 컴포넌트 CSS에서 뺀다", () => {
  const master = readMaster(BUTTON, "button.jwebd");
  assert.equal(master.name, "button");
  assert.deepEqual(
      master.variants, [{axis: "size", values: ["sm", "lg"]}, {axis: "intent", values: ["primary", "neutral"]}]);
  assert.deepEqual(master.slots, ["label"]);
  assert.deepEqual(master.dropped, ["body"]);
  assert.equal(master.css, ".btn{padding:8px}\n.btn[data-size=lg]{padding:16px}");
  assert.equal(readMaster(page("", "<div>마스터 아님</div>")), null);
  assert.deepEqual(parseVariants("Bad Axis: a; size: ; tone: a|a|b"), [{axis: "tone", values: ["a", "b"]}]);
  assert.deepEqual(
      componentRules("/* c */ :root, html{x:1}\n@media (x){body{y:1}.a{z:1}}"),
      {css: "/* c */\n@media (x){.a{z:1}}", dropped: [":root, html", "body"]});
});

test("인스턴스 갱신: 구조는 마스터에서, 변형·슬롯 내용·id·추가 클래스는 인스턴스 것을 남긴다", () => {
  const masters = componentLibrary([{path: "b", html: BUTTON}]).masters;
  const screen = page(
      ".hero{}",
      "<main><button data-webd-component=\"button\" class=\"old cta\" data-size=\"lg\"" +
          " id=\"go\" style=\"margin:0\"><b data-webd-slot=\"label\">시작</b></button>" +
          "<i data-webd-component=\"ghost\"></i></main>");
  const result = syncInstances(screen, masters);
  assert.deepEqual(result.updated, ["button"]);
  assert.deepEqual(result.missing, ["ghost"]);
  assert.ok(result.html.includes(
      "<button data-webd-component=\"button\" class=\"btn old cta\" data-size=\"lg\" id=\"go\"" +
      " style=\"margin:0\"><span data-webd-slot=\"label\">시작</span></button>"));
  assert.deepEqual(syncInstances(result.html, masters).updated, [], "두 번 맞춰도 같다");
  const reordered = page(
      "",
      "<button data-size=\"lg\" class='btn'  data-webd-component=\"button\"><span data-webd-slot=label>버튼</span></button>");
  assert.deepEqual(syncInstances(reordered, masters).updated, [], "속성 순서·따옴표만 다르면 같은 인스턴스");
  assert.ok(result.html.includes("<i data-webd-component=\"ghost\"></i>"), "마스터가 없는 인스턴스는 그대로");
  assert.equal(
      instanceHtml(masters.get("button")),
      "<button data-webd-component=\"button\" class=\"btn\" data-size=\"sm\"><span data-webd-slot=\"label\">버튼</span></button>");
});

test("컴포넌트 블록: 쓰는 마스터와 그 안의 컴포넌트 CSS만 넣고, 빼면 원문으로 돌아간다", () => {
  const {masters, usage, duplicates} =
      componentLibrary([{path: "b", html: BUTTON}, {path: "c", html: CARD}, {path: "c2", html: CARD}]);
  assert.deepEqual(duplicates, [{name: "card", paths: ["c", "c2"]}]);
  assert.deepEqual(usage.get("button"), [{path: "c", count: 1}, {path: "c2", count: 1}]);
  const screen = page("", "<div data-webd-component=\"card\"></div>");
  const css = componentCss(screen, masters);
  assert.match(css, /^@layer webd-components \{\n {2}\/\* button \*\/[\s\S]*\/\* card \*\/[\s\S]*\}\n$/);
  const stored = withComponentBlock(screen, css);
  assert.match(stored, /<head><style data-webd-components>@layer webd-components/);
  assert.equal(stripComponentBlock(stored).html, screen);
  assert.equal(withComponentBlock(stored, ""), screen);
  assert.equal(
      componentCss(CARD, masters).includes("/* card */"), false, "마스터 문서는 자기 CSS를 블록에 넣지 않는다");
});

async function project(t) {
  const dir = mkdtempSync(join(tmpdir(), "webd-components-"));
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
  const add = (name, html) => {
    const file = join(dir, name + ".html");
    writeFileSync(file, html);
    mkdirSync(root, {recursive: true});
    return cli(["new", file, join(root, name + ".jwebd")]).path;
  };
  return {root, cli, add};
}

test("components CLI: list·check·sync가 편집기와 같은 계산으로 프로젝트 문서를 맞춘다", async t => {
  const {root, cli, add} = await project(t);
  add("button", BUTTON);
  const home = add(
      "home",
      page(
          ".x{}",
          "<button data-webd-component=\"button\" data-size=\"lg\"><span data-webd-slot=\"label\">가입</span></button>"));
  const list = cli(["components", "list", root]);
  assert.deepEqual(list.masters.map(m => [m.name, m.usage.length]), [["button", 1]]);
  assert.deepEqual(cli(["components", "check", root], 2).issues.map(i => [i.kind, i.name]), [["outdated", "button"]]);
  const dry = cli(["components", "sync", root, "--dry-run"]);
  assert.deepEqual(dry.documents.filter(d => d.changed).map(d => d.path), [join("home.jwebd")]);
  cli(["components", "sync", root]);
  assert.deepEqual(cli(["components", "check", root]).issues, []);
  const html = cli(["html", home]).html;
  assert.match(
      html, /<style data-webd-components>@layer webd-components \{\n {2}\/\* button \*\/\n {2}\.btn\{padding:8px\}/);
  assert.match(
      html,
      /<button data-webd-component="button" class="btn" data-size="lg"><span data-webd-slot="label">가입<\/span><\/button>/);
  assert.equal(
      cli(["components", "sync", root]).documents.filter(d => d.changed).length, 0, "다시 맞추면 바뀌는 문서가 없다");
  cli(["components", "list", tmpdir()], 3);
});

test("매트릭스: 변형 조합 × 마스터 CSS에 있는 상태만 칸으로 두고, 상태는 속성으로 건다", async () => {
  const {matrixHtml, variantCombos} = await import("../skills/webd-library/ui/component-matrix.mjs");
  const css = ".btn{padding:8px}\n.btn:hover{color:red}\n.btn:disabled{opacity:.4}";
  const master = readMaster(page(
      css,
      "<button class=\"btn\" data-webd-master=\"button\" data-webd-variants=\"size: sm|lg; tone: a|b|c\">버튼</button>"));
  const masters = new Map([[master.name, master]]);
  const result = matrixHtml(master, masters, {tokens: "@layer webd-tokens{:root{--x:1px}}"});
  assert.equal(result.combos, 6);
  assert.deepEqual(result.states, ["default", "hover", "disabled"]);
  assert.equal(result.html.match(/<td>/g).length, 18);
  assert.match(result.html, /\.btn\[data-webd-hover\]\{color:red\}/, "마우스를 올려도 바뀌지 않게 :hover를 속성으로");
  assert.match(
      result.html,
      /<button data-webd-component="button" class="btn" data-size="lg" data-tone="c" data-webd-disabled disabled aria-disabled="true">/);
  assert.equal(
      variantCombos([
        {axis: "a", values: Array.from({length: 9}, (_, i) => "v" + i)},
        {axis: "b", values: Array.from({length: 9}, (_, i) => "w" + i)}
      ]).length,
      64);
});
