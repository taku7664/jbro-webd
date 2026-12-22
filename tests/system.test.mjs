// 디자인 시스템 출력: Tailwind 이름공간·DTCG 묶음, CLI system build(파일 목록·다시 만들기·남의 파일 지키기·사라진 조각 지우기).
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";

const outputs = await studioModule("tools/tokens/outputs.mjs");
const page = (css, body) => `<!doctype html><html><head><style>${css}</style></head><body>\n${body}\n</body></html>`;

test("Tailwind 이름공간과 DTCG 묶음", () => {
  assert.equal(outputs.tailwindName("color", "color.bg"), "--color-bg");
  assert.equal(outputs.tailwindName("color", "palette.accent.9"), "--color-palette-accent-9");
  assert.equal(outputs.tailwindName("dimension", "space.4"), "--spacing-4");
  assert.equal(outputs.tailwindName("dimension", "font.size.sm"), "--text-sm");
  assert.equal(outputs.tailwindName("dimension", "breakpoint.md"), "--breakpoint-md");
  assert.equal(outputs.tailwindName("cubicBezier", "easing.standard"), "--ease-standard");
  assert.equal(outputs.tailwindName("dimension", "size.icon"), "--size-icon", "이름공간 밖은 토큰 이름 그대로");
  const tok = (type, raw, value) => ({type, raw, value, problems: []});
  const light = new Map([
    ["color.bg", tok("color", "#fff", {colorSpace: "srgb", components: [1, 1, 1]})],
    ["space.4", tok("dimension", {value: 16, unit: "px"}, {value: 16, unit: "px"})]
  ]);
  const dark = new Map([
    ["color.bg", tok("color", "#000", {colorSpace: "srgb", components: [0, 0, 0]})], ["space.4", light.get("space.4")]
  ]);
  assert.match(outputs.tailwindTheme(light).css, /@theme \{\n  --color-bg: #ffffff;\n  --spacing-4: 16px;\n\}/);
  const clash = new Map([
    ["font.size.sm", tok("dimension", {}, {value: 14, unit: "px"})],
    ["text.sm", tok("dimension", {}, {value: 13, unit: "px"})]
  ]);
  const theme = outputs.tailwindTheme(clash);
  assert.match(theme.css, /--text-sm: 14px;/);
  assert.deepEqual(theme.collisions, [{name: "--text-sm", paths: ["font.size.sm", "text.sm"]}], "겹친 토큰을 알린다");
  assert.deepEqual(outputs.dtcgBundle([{name: "light", tokens: light}, {name: "dark", tokens: dark}]), {
    color: {bg: {$type: "color", $value: "#fff", $extensions: {"com.jbro.webd": {modes: {dark: "#000"}}}}},
    space: {4: {$type: "dimension", $value: {value: 16, unit: "px"}}}
  });
});

test("system build CLI: 여섯 가지 출력, 다시 만들기, 남의 파일은 덮지 않고, 사라진 컴포넌트 조각은 지운다", async t => {
  const dir = mkdtempSync(join(tmpdir(), "webd-system-"));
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
  cli(["system", "build", root], 3);
  cli(["tokens", "init", root]);
  mkdirSync(root, {recursive: true});
  writeFileSync(
      join(dir, "b.html"),
      page(
          ".btn{padding:var(--space-2)}",
          "<button class=\"btn\" data-webd-master=\"button\" data-webd-variants=\"size: sm|lg\"><span data-webd-slot=\"label\">버튼</span></button>"));
  const master = cli(["new", join(dir, "b.html"), join(root, "button.jwebd")]).path;
  const built = cli(["system", "build", root]);
  const out = join(root, "system");
  assert.equal(built.out, out);
  assert.deepEqual(
      built.written.sort(),
      ["DESIGN.md", "components/button.html", "styleguide.html", "tailwind.css", "tokens.css", "tokens.json"]);
  const read = name => readFileSync(join(out, name), "utf8");
  assert.match(read("tokens.css"), /:root \{[\s\S]*--color-bg:[\s\S]*\[data-theme="dark"\]/);
  assert.match(read("tailwind.css"), /@theme \{[\s\S]*--breakpoint-md: 768px;[\s\S]*@import "\.\/tokens\.css";/);
  assert.equal(JSON.parse(read("tokens.json")).color.bg.$type, "color");
  assert.match(
      read("DESIGN.md"), /\| color\.text \| `--color-text` \| `[^`]+` \| `[^`]+` \| \d+\.\d\d \|/, "모드별 값과 대비");
  assert.match(read("DESIGN.md"), /### button[\s\S]*변형: `size: sm\|lg`[\s\S]*```html\n<button/);
  assert.match(read("styleguide.html"), /<iframe title="button 매트릭스"[^>]*srcdoc="&lt;!doctype html&gt;/);
  assert.match(read("components/button.html"), /\.btn\{padding:var\(--space-2\)\}[\s\S]*<\/style>\n<button/);
  assert.deepEqual(cli(["system", "build", root]).written.length, 6, "다시 만들면 덮어쓴다");
  assert.deepEqual(Object.keys(JSON.parse(read(".webd-system.json")).files).sort(), built.written.sort(), "생성 기록");

  writeFileSync(join(out, "components", "mine.html"), "<!-- webd-system: 손으로 쓴 조각 -->");
  rmSync(master);
  const again = cli(["system", "build", root]);
  assert.deepEqual(again.removed, ["components/button.html"], "생성 기록에 있는 조각만 지운다");
  assert.ok(existsSync(join(out, "components", "mine.html")), "표시가 있어도 기록에 없으면 남는다");
  // 한 번 만든 폴더라도 손으로 바꾼 파일은 덮지 않는다(tokens.json처럼 표시를 넣을 수 없는 파일 포함)
  for (const [name, text] of [["tokens.json", "{\"mine\": true}\n"], ["DESIGN.md", "# 손으로 쓴 문서\n"]]) {
    const before = read(name);
    writeFileSync(join(out, name), text);
    assert.match(cli(["system", "build", root], 2).error, new RegExp(name.replace(".", "\\.")));
    assert.equal(read(name), text);
    writeFileSync(join(out, name), before);
  }
  assert.equal(cli(["system", "build", root]).written.length, 5, "되돌리면 다시 만든다");
  rmSync(join(out, ".webd-system.json"));
  const orphan = cli(["system", "build", root]);
  assert.deepEqual([orphan.written, orphan.skipped.length], [[], 5], "기록에 없으면 내용이 같아도 건드리지 않는다");
  assert.deepEqual(JSON.parse(read(".webd-system.json")).files, {}, "그런 파일은 기록에도 올리지 않는다");
  cli(["tokens", "set", root, "color.bg", "#102030"]);
  assert.match(cli(["system", "build", root], 2).error, /tokens\.css/, "그래서 다음 출력 때도 덮지 않는다");
  writeFileSync(join(out, "tokens.css"), "/* webd-system: 손으로 고친 파일 */\n");
  assert.match(cli(["system", "build", root], 2).error, /tokens\.css/, "기록이 없으면 표시가 있어도 남의 것");
});

test("출력하다 중간에 멈춰도 다시 만들 때 이미 바꾼 파일을 이 도구 것으로 알아본다", async t => {
  const dir = mkdtempSync(join(tmpdir(), "webd-system-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const {createProject} = await studioModule("scripts/project.mjs");
  const home = join(dir, "home");
  const {root} = createProject(join(dir, "Site"), {home});
  const env = {...process.env, WEBD_HOME: home};
  const cli = args => {
    const r = spawnSync(
        process.execPath, [fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url)), ...args, "--json"],
        {encoding: "utf8", env, windowsHide: true});
    assert.equal(r.status, 0, r.stderr);
  };
  const {buildSystem} = await import("../skills/webd-library/features/system/system-output.mjs");
  cli(["tokens", "init", root]);
  await buildSystem(root);
  const out = join(root, "system");
  // 쓰는 순서: tokens.css → tailwind.css → tokens.json → DESIGN.md → styleguide.html (color.bg는 다섯 파일 모두 바꾼다)
  const ORDER = ["tokens.css", "tailwind.css", "tokens.json", "DESIGN.md", "styleguide.html"];
  const snapshot = () => Object.fromEntries(ORDER.map(name => [name, readFileSync(join(out, name), "utf8")]));
  for (const [stop, value] of [[2, "#123456"], [3, "#654321"]]) {
    cli(["tokens", "set", root, "color.bg", value]);
    const before = snapshot();
    let count = 0;
    const replace = (file, bytes) => {
      if (!file.endsWith(".webd-system.json") && ++count === stop) throw new Error("디스크 꽉 참");
      writeFileSync(file, bytes);
    };
    await assert.rejects(buildSystem(root, {replace}), /디스크 꽉 참/);
    const after = snapshot();
    ORDER.forEach((name, index) => {
      if (index < stop - 1)
        assert.notEqual(after[name], before[name], `${stop}번째에서 멈추기 전 ${name}은 바뀜`);
      else
        assert.equal(after[name], before[name], `${stop}번째에서 멈춘 뒤 ${name}은 그대로`);
    });
    const during = JSON.parse(readFileSync(join(out, ".webd-system.json"), "utf8")).files;
    for (const name of ORDER)
      assert.ok(
          Array.isArray(during[name]) && during[name].length === 2 &&
              during[name].includes(createHash("sha256").update(after[name]).digest("hex")),
          `멈춘 기록의 ${name}은 지금 파일 해시와 새 해시 둘`);
  }
  cli(["tokens", "set", root, "color.bg", "#abcdef"]);
  const result = await buildSystem(root);
  assert.match(readFileSync(join(out, "tokens.css"), "utf8"), /#abcdef/i, "다시 만들면 끝까지 쓴다");
  assert.equal(result.written.length, 5);
  assert.deepEqual(
      Object.values(JSON.parse(readFileSync(join(out, ".webd-system.json"), "utf8")).files).filter(Array.isArray), [],
      "끝나면 새 해시만 남는다");
});

test("편집기 알림은 만든·건너뛴·지운 파일 수와 경고를 함께 보여 준다", async () => {
  const {systemBuildMessage} = await import("../skills/webd-library/ui/system-message.mjs");
  assert.equal(
      systemBuildMessage({out: "S", written: [], skipped: ["a", "b"], removed: [], warnings: []}),
      "디자인 시스템 파일 0개를 만들었어요: S · 기록에 없는 같은 내용 파일 2개는 그대로 뒀어요");
  assert.equal(
      systemBuildMessage({out: "S", written: ["a"], skipped: [], removed: ["c"], warnings: ["w1", "w2"]}),
      "디자인 시스템 파일 1개를 만들었어요: S · 사라진 조각 1개를 지웠어요 · 경고 2개: w1");
});
