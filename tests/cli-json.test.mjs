// CLI만으로 모든 일을 할 수 있는지: 편집기 화면에 있는 기능(되살리기·코멘트)과 --json 출력.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawn, spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const cli = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
const html = (color) =>
    `<!doctype html><html><head><style>body{margin:0;background:transparent}button{width:80px;height:30px;background:${
        color};border:0}</style></head><body><button>확인</button></body></html>`;

function setup() {
  const root = mkdtempSync(join(tmpdir(), "webd-cli-json-"));
  // 실제 ~/.jbro-studio에 작업 기록이 쌓이지 않게 셸 설정 폴더도 임시로 둔다.
  const home = join(root, "studio-home");
  const env = {...process.env, WEBD_HOME: home};
  const run = (...args) =>
      spawnSync(process.execPath, [cli, ...args, "--json"], {encoding: "utf8", timeout: 60000, env});
  const json = (...args) => {
    const r = run(...args);
    assert.equal(r.status, 0, `${args.join(" ")}: ${r.stderr}`);
    return JSON.parse(r.stdout);
  };
  const file = (name, color) => {
    const p = join(root, name);
    writeFileSync(p, html(color));
    return p;
  };
  const create = (name, color, ...options) =>
      json("new", file(name + ".html", color), join(root, name + ".jwebd"), ...options).path;
  return {
    root,
    create,
    home,
    run,
    json,
    file,
    done: () => rmSync(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 100})
  };
}

test("CLI --json: 새로 만들고 새 버전으로 저장한 뒤 이전 버전을 되살린다", () => {
  const t = setup();
  try {
    const path = t.create("버튼", "#c33", "--category", "button", "--desc", "주 버튼");
    const {meta} = t.json("file-info", path);
    assert.deepEqual([meta.category, meta.description, meta.versions], ["button", "주 버튼", 1]);
    t.json("save-file", path, "--file", t.file("b.html", "#36c"), "--tags", "확인");
    const {files} = t.json("versions", "list", path);
    assert.equal(files.length, 1);
    assert.deepEqual(t.json("show", path).tags, ["확인"]);
    assert.equal(t.json("restore", path, "--file", files[0]).restored, files[0]);
    assert.match(t.json("html", path).html, /#c33/);
  } finally {
    t.done();
  }
});

test("CLI --json: 실패하면 stdout은 비우고 stderr에 {error, code}, 종료 코드 3(대상 없음)·1(사용 오류)", () => {
  const t = setup();
  try {
    const missing = join(t.root, "없음.jwebd");
    for (const args of [["show", missing], ["file-info", missing], ["versions", "list", missing]]) {
      const r = t.run(...args);
      assert.equal(r.status, 3, args.join(" "));
      assert.equal(r.stdout, "");
      assert.deepEqual(JSON.parse(r.stderr), {error: "원본 파일이 없습니다.", code: 3});
    }
    assert.equal(t.run("show", "20261111-버튼").status, 1, "보관함 ID는 받지 않는다");
    const id = t.create("버튼", "#c33", "--category", "button");
    for (const args of [["restore", id], ["export", id]]) {
      const r = t.run(...args);
      assert.equal(r.status, 1, args.join(" "));
      assert.equal(JSON.parse(r.stderr).code, 1);
    }
  } finally {
    t.done();
  }
});

test("CLI: 문서 전체 코멘트를 추가·조회·닫기하고 잘못된 대상은 종료 코드 1", () => {
  const t = setup();
  try {
    const id = t.create("문서 코멘트", "#36c");
    const added = t.json("comments", "add", id, "--scope", "document", "--text", "전체 톤을 낮춰 주세요");
    assert.equal(added.thread.scope, "document");
    assert.equal(added.thread.label, "문서 전체");
    t.json("comments", "add", id, "--target", "button:1", "--text", "버튼 색");
    assert.deepEqual(
        t.json("comments", "list", id, "--scope", "document").threads.map((item) => item.id), [added.thread.id]);
    assert.equal(t.json("comments", "list", id, "--scope", "element").threads.length, 1);
    assert.equal(t.json("comments", "show", id, "--thread", added.thread.id).thread.scope, "document");
    assert.equal(t.json("comments", "close", id, "--thread", added.thread.id).thread.state, "closed");
    assert.equal(t.json("comments", "list", id, "--state", "closed", "--scope", "document").threads.length, 1);
    assert.equal(t.json("comments", "reopen", id, "--thread", added.thread.id).thread.state, "pending");
    assert.equal(t.run("comments", "add", id, "--text", "대상 없음").status, 1);
    assert.equal(
        t.run("comments", "add", id, "--scope", "document", "--target", "button:1", "--text", "둘 다").status, 1);
    assert.equal(t.run("comments", "list", id, "--scope", "page").status, 1);
  } finally {
    t.done();
  }
});

test("webd-studio.cmd는 받은 라이브러리로 홈 서버를 연다", {timeout: 60000}, async t => {
  if (process.platform !== "win32") return t.skip("Windows 배치 파일입니다.");
  const f = setup();
  t.after(f.done);
  const bat = fileURLToPath(new URL("../webd-studio.cmd", import.meta.url));
  const lib = join(f.root, "라이브러리");
  const child = spawn("cmd.exe", ["/d", "/c", bat, lib, "--no-open", "--json"],
                      {env: {...process.env, WEBD_HOME: f.home}, windowsHide: true});
  t.after(() => spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], {stdio: "ignore"}));
  let out = "";
  const info = await new Promise((done, failed) => {
    child.stdout.on("data", chunk => {
      out += chunk;
      const line = out.split(/\r?\n/).find(l => l.startsWith("{"));
      if (line) done(JSON.parse(line));
    });
    child.on("exit", code => failed(new Error(`홈 서버가 먼저 끝났습니다(${code}).`)));
  });
  assert.equal(info.lib, lib);
  assert.ok(existsSync(join(lib, ".webd-library")));
  assert.equal((await fetch(info.url)).status, 200);
});
