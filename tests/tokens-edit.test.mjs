// 토큰 고치기: 패널과 CLI가 같은 계산(features/tokens/token-edit.mjs)으로 모드별 값·이름·삭제·충돌을 다룬다.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {editTokens, tokenTable} from "../skills/webd-library/features/tokens/token-edit.mjs";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";

const CLI = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));

async function project(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-tokedit-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const {createProject} = await studioModule("scripts/project.mjs");
  const home = join(root, "home");
  const {root: folder} = createProject(join(root, "Site"), {home});
  const env = {...process.env, WEBD_HOME: home};
  const cli = (args, code = 0) => {
    const r = spawnSync(process.execPath, [CLI, ...args, "--json"], {encoding: "utf8", env});
    assert.equal(r.status, code, r.stderr);
    return JSON.parse(r.stdout || r.stderr);
  };
  cli(["tokens", "init", folder]);
  const page = (name, css) => {
    const html = join(folder, name + ".html");
    writeFileSync(html, `<!doctype html><html><head><style>${css}</style></head><body><p>a</p></body></html>`);
    return cli(["new", html, join(folder, name + ".jwebd")]).path;
  };
  return {folder, cli, page, home};
}

const cell = (table, path, mode) => table.rows.find(row => row.path === path).values[mode];

test("토큰 표: 모드별 값과 쓰는 곳(문서 var 수 + 별칭 수)", async t => {
  const {folder, page} = await project(t);
  page("a", "p{color:var(--color-text);background:var(--color-bg)}");
  page("b", "p{color:var(--color-text)}");
  const table = await tokenTable(folder);
  assert.deepEqual(table.modes, ["light", "dark"]);
  const text = table.rows.find(row => row.path === "color.text");
  assert.equal(text.values.light.text, "{palette.neutral.12}");
  assert.equal(text.values.light.shared, true);
  assert.deepEqual(text.documents.map(d => d.count), [1, 1]);
  assert.equal(text.uses, 2);
  assert.equal(table.rows.find(row => row.path === "palette.neutral.12").aliases, 1);
  assert.equal(cell(table, "palette.accent.9", "dark").shared, false);
});

test("토큰 고치기: 다크 값만 바꾸면 라이트는 그대로, 순환·충돌·쓰는 곳 있는 삭제는 거절", async t => {
  const {folder} = await project(t);
  let table = await tokenTable(folder);
  const lightBefore = cell(table, "color.action", "light").css;
  const set = await editTokens(
      folder, {action: "set", stamp: table.stamp, path: "color.action", mode: "dark", text: "#ff0000"});
  assert.equal(set.file, "color-dark.tokens.json");
  table = await tokenTable(folder);
  assert.equal(cell(table, "color.action", "dark").css, "#ff0000");
  assert.equal(cell(table, "color.action", "light").css, lightBefore);

  // F2: 읽은 뒤 파일이 바뀌면 거절
  const stale = table.stamp;
  await editTokens(folder, {action: "set", stamp: stale, path: "radius.sm", text: "6px"});
  await assert.rejects(
      editTokens(folder, {action: "set", stamp: stale, path: "radius.md", text: "6px"}),
      error => error.code === 409 && error.stale);
  // F1: 순환하는 별칭은 쓰지 않고 파일도 그대로
  table = await tokenTable(folder);
  const semantic = join(folder, "tokens", "semantic.tokens.json");
  const before = readFileSync(semantic, "utf8");
  await editTokens(folder, {action: "set", stamp: table.stamp, path: "gap.tight", text: "{gap.normal}"});
  table = await tokenTable(folder);
  await assert.rejects(
      editTokens(folder, {action: "set", stamp: table.stamp, path: "gap.normal", text: "{gap.tight}"}),
      error => error.code === 1 && /순환/.test(error.message));
  assert.notEqual(readFileSync(semantic, "utf8"), before);
  assert.match(readFileSync(semantic, "utf8"), /"\{space\.4\}"/);
  // 잘못된 값
  table = await tokenTable(folder);
  await assert.rejects(
      editTokens(folder, {action: "set", stamp: table.stamp, path: "radius.md", text: "넓게"}),
      error => error.code === 1);
  // F3: 별칭이 가리키는 토큰은 지울 수 없다
  await assert.rejects(
      editTokens(folder, {action: "delete", stamp: table.stamp, path: "palette.accent.9"}),
      error => error.code === 409 && error.row.uses > 0);
  await editTokens(
      folder, {action: "add", stamp: table.stamp, path: "color.card", type: "color", text: "{palette.neutral.2}"});
  table = await tokenTable(folder);
  assert.equal(cell(table, "color.card", "dark").css, cell(table, "palette.neutral.2", "dark").css);
  await editTokens(folder, {action: "delete", stamp: table.stamp, path: "color.card"});
  assert.equal((await tokenTable(folder)).rows.some(row => row.path === "color.card"), false);
});

test("토큰 이름 바꾸기: 별칭과 프로젝트 문서 var()를 함께 고치고 문서 토큰 블록도 맞춘다", async t => {
  const {folder, cli, page} = await project(t);
  const docs =
      ["a", "b", "c"].map(name => page(name, "p{color:var(--color-text);border-color:var(--color-text-muted)}"));
  const preview = cli(["tokens", "rename", folder, "color.text", "color.ink", "--dry-run"]);
  assert.deepEqual(preview.files, ["semantic.tokens.json"]);
  assert.equal(preview.documents.length, 3);
  assert.equal(cli(["html", docs[0]]).html.includes("--color-ink"), false);
  cli(["tokens", "rename", folder, "color.text", "color.ink"]);
  for (const doc of docs) {
    const html = cli(["html", doc]).html;
    assert.equal((html.match(/var\(--color-text\)/g) ?? []).length, 0);
    assert.equal((html.match(/var\(--color-ink\)/g) ?? []).length, 1);
    assert.equal((html.match(/var\(--color-text-muted\)/g) ?? []).length, 1);
    assert.match(html, /--color-ink: #/);
  }
  assert.equal(cli(["tokens", "delete", folder, "color.ink"], 2).code, 2);
  const table = cli(["tokens", "table", folder]);
  assert.equal(table.rows.find(row => row.path === "color.ink").uses, 3);
});

test("토큰 이름 바꾸기: 문서 하나를 저장하지 못하면 토큰 파일과 이미 저장한 문서를 원래대로 되돌린다", async t => {
  const {folder, cli, page, home} = await project(t);
  const docs = ["a", "b", "c"].map(name => page(name, "p{color:var(--color-text)}"));
  const tokenFile = join(folder, "tokens", "semantic.tokens.json");
  const before = [tokenFile, ...docs].map(file => readFileSync(file));
  // 둘째 문서의 원본 잠금을 살아 있는 프로세스(이 테스트)가 잡고 있게 해 저장이 실패하게 한다
  const {fileLockPath} = await studioModule("tools/lock/file-lock.mjs");
  const lock = fileLockPath(docs[1], home);
  mkdirSync(dirname(lock), {recursive: true});
  writeFileSync(lock, String(process.pid));
  const failed = cli(["tokens", "rename", folder, "color.text", "color.ink"], 2);
  assert.match(failed.error ?? failed.message ?? JSON.stringify(failed), /되돌렸습니다/);
  assert.deepEqual(
      [tokenFile, ...docs].map(file => readFileSync(file).equals(before.shift())), [true, true, true, true]);
  // 잠금이 풀리면 같은 명령을 다시 실행해 끝낼 수 있다
  rmSync(lock);
  cli(["tokens", "rename", folder, "color.text", "color.ink"]);
  for (const doc of docs)
    assert.match(cli(["html", doc]).html, /var\(--color-ink\)/);
});

test("토큰 고치기: 경로가 달라도 CSS 변수 이름이 겹치는 추가·이름 바꾸기는 쓰기 전에 거절한다", async t => {
  const {folder, cli} = await project(t);
  const tokenFile = join(folder, "tokens", "semantic.tokens.json");
  const before = readFileSync(tokenFile);
  // color.text-muted는 --color-text-muted, color-text.muted도 같은 이름이 된다
  assert.match(
      cli(["tokens", "add", folder, "color-text.muted", "#000000", "--type", "color"], 1).error ?? "",
      /--color-text-muted/);
  assert.match(cli(["tokens", "rename", folder, "color.bg", "color-text.muted"], 1).error ?? "", /--color-text-muted/);
  assert.ok(readFileSync(tokenFile).equals(before));
});

test("토큰 이름 바꾸기: 준비한 뒤 다른 곳에서 저장한 문서는 덮지 않고 멈춘 뒤 모두 되돌린다", async t => {
  const {folder, page, home} = await project(t);
  const docs = ["a", "b", "c"].map(name => page(name, "p{color:var(--color-text)}"));
  const tokenFile = join(folder, "tokens", "semantic.tokens.json");
  const tokensBefore = readFileSync(tokenFile);
  const [{withDocument}, {save}] =
      await Promise.all([import("../skills/webd-library/scripts/document-cli.mjs"), import("../skills/webd-library/features/document/document-store.mjs")]);
  const previous = process.env.WEBD_HOME;
  process.env.WEBD_HOME = home;
  t.after(
      () => (previous === undefined ? delete process.env.WEBD_HOME : (process.env.WEBD_HOME = previous)));
  // 다른 창이 둘째 문서에 새 내용을 저장한다
  const external = async () => {
    const html = join(folder, "external.html");
    writeFileSync(
        html,
        "<!doctype html><html><head><style>p{color:var(--color-text);margin:3px}</style></head>" +
            "<body><p>바깥 저장</p></body></html>");
    await withDocument({_: [docs[1]]}, {}, (_, session) => save(session.lib, {id: session.id, file: html}));
  };
  const {stamp} = await tokenTable(folder);
  const others = [docs[0], docs[2]].map(file => readFileSync(file));
  await assert.rejects(
      editTokens(folder, {action: "rename", stamp, path: "color.text", to: "color.ink"}, {afterPrepare: external}),
      error => error.code === 2 && /다른 곳에서/.test(error.message));
  assert.ok(readFileSync(tokenFile).equals(tokensBefore));
  assert.deepEqual([docs[0], docs[2]].map((file, i) => readFileSync(file).equals(others[i])), [true, true]);
  const kept = await withDocument({_: [docs[1]]}, {save: false}, (_, session) => readFileSync(session.file, "utf8"));
  assert.match(kept, /바깥 저장/);
});

test("토큰 이름 바꾸기: 준비한 뒤 다른 곳에서 같은 토큰 파일을 저장했으면 덮지 않고 멈춘다", async t => {
  const {folder, page} = await project(t);
  const docs = ["a", "b"].map(name => page(name, "p{color:var(--color-text)}"));
  const tokenFile = join(folder, "tokens", "semantic.tokens.json");
  const docsBefore = docs.map(file => readFileSync(file));
  // 다른 창이 같은 파일의 다른 토큰(color.bg) 설명을 고쳐 저장한다
  const external = () => {
    const json = JSON.parse(readFileSync(tokenFile, "utf8"));
    json.color.bg.$description = "바깥 저장";
    writeFileSync(tokenFile, JSON.stringify(json, null, 2) + "\n");
  };
  const {stamp} = await tokenTable(folder);
  await assert.rejects(
      editTokens(folder, {action: "rename", stamp, path: "color.text", to: "color.ink"}, {afterPrepare: external}),
      error => error.stale === true);
  const json = JSON.parse(readFileSync(tokenFile, "utf8"));
  assert.equal(json.color.bg.$description, "바깥 저장");
  assert.ok(json.color.text);
  assert.deepEqual(docs.map((file, i) => readFileSync(file).equals(docsBefore[i])), [true, true]);
});

test("토큰 고치기: 다른 프로세스가 토큰 파일 잠금을 잡고 있으면 쓰지 않고 충돌로 멈춘다", async t => {
  const {folder, cli, home} = await project(t);
  const tokenFile = join(folder, "tokens", "semantic.tokens.json");
  const before = readFileSync(tokenFile);
  const {fileLockPath} = await studioModule("tools/lock/file-lock.mjs");
  const lock = fileLockPath(tokenFile, home);
  mkdirSync(dirname(lock), {recursive: true});
  writeFileSync(lock, String(process.pid));
  const busy = cli(["tokens", "set", folder, "color.bg", "#123456"], 2);
  assert.match(busy.error, /저장하는 중/);
  assert.ok(readFileSync(tokenFile).equals(before));
  rmSync(lock);
  cli(["tokens", "set", folder, "color.bg", "#123456"]);
  assert.equal(readFileSync(tokenFile).equals(before), false);
});
