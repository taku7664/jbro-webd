import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readdirSync, writeFileSync, readFileSync, rmSync, mkdirSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";

import {start, target} from "../skills/webd-library/scripts/studio-entry.mjs";

const BLUE = "<html><head><style>button{background:blue}</style></head><body><button>Play</button></body></html>";
const RED = BLUE.replace("blue", "red");

async function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-file-"));
  const project = join(root, "project");
  mkdirSync(project);
  const file = join(project, "시작 #1.html");
  writeFileSync(file, BLUE);
  const server = start({home: join(root, "home")});
  t.after(async () => {
    await server.close();
    rmSync(root, {recursive: true, force: true})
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
    return {call, url, initial: await call()};
  }
  return {file, project, open, server};
}

test("HTML을 열고 초안만 쓰면 원본과 프로젝트에 남는 변경이 없다", async t => {
  const {file, project, server, open} = await fixture(t);
  assert.equal(target(file).kind, "file");
  const {initial, call, url} = await open(file);
  assert.equal(initial.document.temporary, true);
  assert.equal(initial.html, BLUE);
  assert.equal((await call("/draft", {styles: ["button{color:red}"], baseHash: initial.hash})).status, 200);
  await server.release(url.searchParams.get("session"));
  assert.equal((await open(file)).initial.draft, null);
  assert.deepEqual(readdirSync(project), ["시작 #1.html"]);
  assert.equal(readFileSync(file, "utf8"), BLUE);
  assert.throws(() => target("20261111-버튼"), error => error.code === 1);
});

test("첫 저장은 새 jwebd를 만들고 다시 연 문서에서 외부 변경을 덮지 않는다", async t => {
  const {file, project, open} = await fixture(t);
  const first = await open(file);
  const saved = await first.call("/save", {html: RED, baseHash: first.initial.hash, mode: "new"});
  assert.equal(saved.status, 200);
  assert.equal(saved.created, join(project, "시작 #1.jwebd"));
  assert.equal(readFileSync(file, "utf8"), BLUE);
  const a = await open(saved.created), b = await open(saved.created);
  assert.equal(a.initial.html, RED);
  assert.equal(a.initial.meta.versions, 2);
  assert.equal((await a.call("/save", {html: BLUE, baseHash: a.initial.hash})).status, 200);
  const conflict = await b.call("/save", {html: RED, baseHash: b.initial.hash, force: true});
  assert.equal(conflict.status, 409);
  const retry = await b.call("/save", {html: RED, baseHash: b.initial.hash, asName: "충돌 사본"});
  assert.equal(retry.status, 200);
  assert.equal((await open(retry.created)).initial.html, RED);
  assert.equal((await open(saved.created)).initial.html, BLUE);
  const again = await open(file);
  const copy = await again.call("/save", {html: BLUE, baseHash: again.initial.hash});
  assert.equal(copy.created, join(project, "시작 #1 2.jwebd"));
});

test("CLI로 HTML과 그림을 한 파일에 저장하고 원본 없이 열기·복제·HTML 추출이 된다", async t => {
  const {file, project} = await fixture(t);
  const tool = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
  const cli = (args, code = 0, script = tool) => {
    const result = spawnSync(
        process.execPath, [script, ...args, "--json"],
        {encoding: "utf8", windowsHide: true, env: {...process.env, WEBD_HOME: join(project, ".home")}});
    assert.equal(result.status, code, result.stderr);
    return JSON.parse(code ? result.stderr : result.stdout);
  };
  writeFileSync(
      join(project, "icon.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"10\"></svg>");
  mkdirSync(join(project, "css"));
  writeFileSync(join(project, "css", "style.css"), "body{background:url(../icon.svg)}");
  writeFileSync(file, "<link rel=\"stylesheet\" href=\"css/style.css\"><img src=\"icon.svg\">");
  const {path} = cli(["new", file, join(project, "아이콘.jwebd")]);
  assert.match(path, /\.jwebd$/);
  rmSync(join(project, "icon.svg"));
  assert.equal(cli(["html", path]).html.split("data:image/svg+xml;base64").length, 3);
  const info = cli(["file-info", path]);
  writeFileSync(file, RED);
  const saved = cli(["save-file", path, "--file", file, "--base-hash", info.hash]);
  assert.notEqual(saved.hash, info.hash);
  cli(["save-file", path, "--file", file, "--base-hash", info.hash], 2);
  const copy = join(project, "Copy.jwebd");
  cli(["save-as", path, copy]);
  cli(["save-as", path, copy], 1);
  const output = join(project, "out.html");
  cli(["html", copy, "--out", output]);
  assert.equal(readFileSync(output, "utf8"), RED);
  assert.equal(cli(["file-info", copy]).meta.versions, 2);
  cli(["file-info", join(project, "none.jwebd")], 3);
  cli(["new", file, copy, "--unsupported", "1"], 1);
});

test("잘못된 묶음·외부 문서와 같은 이름의 기존 파일은 보존한다", async t => {
  const {project, file, open} = await fixture(t);
  const broken = join(project, "Broken.jwebd");
  writeFileSync(broken, "broken");
  await assert.rejects(open(broken));
  assert.equal(readFileSync(broken, "utf8"), "broken");
  writeFileSync(file, "<script>let unused</script>");
  await assert.rejects(open(file), /정적 HTML/);
  writeFileSync(file, BLUE);
  const next = await open(file);
  assert.equal((await next.call("/save", {html: BLUE, baseHash: next.initial.hash, asName: "../escape"})).status, 400);
  assert.equal(readFileSync(file, "utf8"), BLUE);
});

test("파일 문서의 지침은 명시적 저장 뒤 함께 열린다", async t => {
  const {file, open} = await fixture(t);
  const session = await open(file);
  const guide = await session.call("/guidelines", {action: "show"});
  const result = await session.call("/guidelines", {action: "set", text: "버튼", revision: guide.revision});
  assert.equal(result.status, 200, result.error);
  const {created} = await session.call("/save", {html: BLUE, baseHash: session.initial.hash});
  const loaded = await open(created);
  assert.equal((await loaded.call("/guidelines", {action: "show"})).guidelines.text, "버튼");
});

test("빈 .jwebd를 만들고 이미 있는 문서를 덮지 않는다", async t => {
  const root = mkdtempSync(join(tmpdir(), "webd-blank-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const path = join(root, "빈 화면.jwebd");
  const cli = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
  const env = {...process.env, WEBD_HOME: join(root, "home")};
  const run = (...args) => spawnSync(process.execPath, [cli, ...args, "--json"], {encoding: "utf8", env});
  assert.equal(run("blank", path).status, 0);
  const bytes = readFileSync(path);
  assert.ok(JSON.parse(run("html", path).stdout).html.includes("<main"));
  assert.notEqual(run("blank", path).status, 0);
  assert.deepEqual(readFileSync(path), bytes);
  assert.equal(run("blank", join(root, "bad.html")).status, 1);
});

test("문서 명령은 바뀐 내용만 그 파일에 저장한다", {timeout: 120000}, t => {
  const root = mkdtempSync(join(tmpdir(), "webd-id-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const html = join(root, "버튼.html"), file = join(root, "버튼.jwebd");
  writeFileSync(html, BLUE);
  const cli = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
  const env = {...process.env, WEBD_HOME: join(root, "home")};
  function run(args, code = 0) {
    const r = spawnSync(process.execPath, [cli, ...args, "--json"], {encoding: "utf8", env, windowsHide: true});
    assert.equal(r.status, code, r.stderr);
    return JSON.parse(code ? r.stderr : r.stdout);
  }
  run(["new", html, file]);
  const original = readFileSync(file);
  assert.equal(run(["show", file]).file, file);
  const {hash} = run(["comments", "targets", file]);
  assert.deepEqual(readFileSync(file), original);

  const added =
      run(["comments", "add", file, "--scope", "document", "--text", "테두리를 더 굵게", "--base-hash", hash]);
  assert.equal(run(["comments", "list", file]).threads[0].id, added.thread.id);
  run(["comments", "show", file, "--thread", "없음"], 3);
  writeFileSync(html, RED);
  run(["save-file", file, "--file", html, "--mode", "new"]);
  const {files} = run(["versions", "list", file]);
  assert.equal(files.length, 1);
  assert.equal(run(["restore", file, "--file", files[0]]).id, file);
  assert.match(run(["html", file]).html, /background:blue/);
  run(["show", join(root, "없음.jwebd")], 3);
});
