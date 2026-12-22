import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";

import {findBrowser} from "./helpers/browser.mjs";

const CLI = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
const page = body => `<!doctype html><html><head></head><body>${body}</body></html>`;

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-import-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const lib = join(root, "library"), project = join(root, "게임");
  mkdirSync(project, {recursive: true});
  writeFileSync(join(project, ".webd-library"), "");
  const env = {...process.env, WEBD_HOME: join(root, "home"), WEBD_LIBRARY: lib};
  function run(args, code = 0) {
    const result = spawnSync(
        process.execPath, [CLI, ...args, "--json"], {encoding: "utf8", windowsHide: true, timeout: 110000, env});
    assert.equal(result.status, code, result.stderr || result.stdout);
    return JSON.parse(result.stdout || result.stderr);
  }
  function preset(id, {name = id, folder, html = page("<p>본문</p>"), history = {}, files = {}} = {}) {
    const dir = join(lib, id);
    mkdirSync(join(dir, "history"), {recursive: true});
    writeFileSync(join(dir, "component.html"), html);
    writeFileSync(join(dir, "meta.json"), JSON.stringify({
      id,
      name,
      folder,
      category: "button",
      tags: ["태그"],
      versions: 3,
      createdAt: "2026-12-01T00:00:00+09:00",
      updatedAt: "2026-12-02T00:00:00+09:00",
      viewport: {width: 400, height: 200}
    }));
    for (const [file, text] of Object.entries(history))
      writeFileSync(join(dir, "history", file), text);
    for (const [file, text] of Object.entries(files))
      writeFileSync(join(dir, file), text);
  }
  return {root, lib, project, run, preset};
}

function listFiles(dir) {
  return readdirSync(dir, {recursive: true, withFileTypes: true})
      .filter(entry => entry.isFile())
      .map(entry => join(entry.parentPath, entry.name))
      .sort();
}

test("보관함 폴더는 라이브러리의 가상 폴더가 되고 문서는 라이브러리 바로 아래에, 원본은 그대로 남는다", t => {
  const {lib, project, run, preset} = fixture(t);
  preset("a", {name: "대사창", folder: "잿빛 등대/대화"});
  preset("b", {name: "대사창", folder: "잿빛 등대/대화"});
  preset("c", {name: "값: 50%?"});
  const before = listFiles(lib).map(file => [file, readFileSync(file, "utf8")]);
  const plan = run(["import", project, "--dry-run"]);
  assert.equal(plan.kind, "library");
  assert.equal(listFiles(project).length, 1);
  const {imported, skipped} = run(["import", project]);
  assert.deepEqual(skipped, []);
  assert.deepEqual(imported.map(item => item.path), [
    join(project, "값_ 50%_.jwebd"), join(project, "대사창.jwebd"), join(project, "대사창 2.jwebd")
  ]);
  const folders = JSON.parse(readFileSync(join(project, ".folders.json"), "utf8"));
  assert.deepEqual(folders.folders, ["잿빛 등대", "잿빛 등대/대화"]);
  assert.deepEqual(folders.items, {"대사창.jwebd": "잿빛 등대/대화", "대사창 2.jwebd": "잿빛 등대/대화"});
  assert.deepEqual(listFiles(lib).map(file => [file, readFileSync(file, "utf8")]), before);
  const {meta} = run(["file-info", imported[1].path]);
  assert.equal(meta.name, "대사창");
  assert.equal(meta.versions, 3);
  assert.equal(meta.folder, undefined);
});

test("고른 것만 가져오고 다시 가져와도 이미 있는 파일을 덮지 않는다", t => {
  const {project, run, preset} = fixture(t);
  preset("a", {name: "버튼", folder: "메뉴"});
  preset("b", {name: "버튼", folder: "메뉴"});
  preset("c", {name: "버튼", folder: "메뉴판"});
  assert.equal(
      run(["import", project, "--items", "b"]).imported[0].path, join(project, "버튼 2.jwebd"));
  const time = statSync(join(project, "버튼 2.jwebd")).mtimeMs;
  const second = run(["import", project, "--folder", "메뉴"]);
  assert.deepEqual(second.imported.map(item => item.id), ["a"]);
  assert.deepEqual(second.skipped.map(item => item.id), ["b"]);
  assert.equal(statSync(join(project, "버튼 2.jwebd")).mtimeMs, time);
  run(["import", project, "--items", "b"], 2);
  run(["import", project, "--items", "없음"], 3);
  run(["import", project, "--from", join(project, "없음")], 3);
  run(["import", project, "--모름", "1"], 1);
});

test("보관함이 바뀌고 가져온 파일을 고친 뒤에도 이름이 같은 새 프리셋만 가져온다", t => {
  const {root, lib, project, run, preset} = fixture(t);
  preset("m", {name: "버튼"});
  const [{path}] = run(["import", project]).imported;
  const edited = join(root, "수정.html");
  writeFileSync(edited, page("<button>고침</button>"));
  run(["save-file", path, "--file", edited, "--base-hash", run(["file-info", path]).hash]);
  preset("a", {name: "버튼"});
  const {imported, skipped} = run(["import", project]);
  assert.deepEqual(imported.map(item => [item.id, item.path]), [["a", join(project, "버튼 2.jwebd")]]);
  assert.deepEqual(skipped.map(item => item.id), ["m"]);

  // 번호 사이가 비거나 다른 폴더로 옮긴 파일도 이미 가져온 것이다
  rmSync(path);
  mkdirSync(join(project, "정리"));
  renameSync(join(project, "버튼 2.jwebd"), join(project, "정리", "새 이름.jwebd"));
  const plan = run(["import", project, "--dry-run"]);
  assert.deepEqual(plan.items.map(item => [item.id, item.exists]), [["a", true], ["m", false]]);

  // ID가 같아도 다른 보관함에서 따로 만든 프리셋은 가져온다
  const meta = join(lib, "a", "meta.json");
  writeFileSync(
      meta, JSON.stringify({...JSON.parse(readFileSync(meta, "utf8")), createdAt: "2026-12-03T00:00:00+09:00"}));
  assert.equal(run(["import", project, "--dry-run"]).items.find(item => item.id === "a").exists, false);
});

test("폴더 안 스타일시트는 파일에 넣고, 글꼴이 아닌 외부 스타일시트를 쓰면 이유를 알리고 건너뛴다", t => {
  const {project, run, preset} = fixture(t);
  const linked = (...tags) => page("<p>본문</p>").replace("<head>", "<head>" + tags.join(""));
  preset("a", {
    html: linked("<link rel=\"stylesheet\" href=\"style.css\" media=\"screen\">", "<style>@import 'more.css';</style>"),
    files: {
      "style.css": "@import url(\"base.css\") print; p{color:red;background:url(판.svg)}",
      "base.css": "p{margin:1px}",
      "more.css": "@import 'https://fonts.example/b.css'; p{padding:2px}",
      "판.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\"/>"
    }
  });
  preset("b", {html: linked("<link rel=\"stylesheet\" href=\"https://cdn.example/app.css\">")});
  preset("c", {html: linked("<link rel=\"icon\" href=\"https://cdn.example/i.png\">")});
  const {imported, skipped} = run(["import", project]);
  assert.deepEqual(imported.map(item => [item.id, item.notes]), [["a", ["외부 글꼴 링크 제외"]], ["c", []]]);
  assert.match(skipped[0].reason, /외부 스타일시트.*app\.css/);
  const {html} = run(["html", imported[0].path]);
  assert.match(html, /<style media="screen">@media print \{p\{margin:1px\}\} p\{color:red;background:url\(data:image/);
  assert.match(html, /p\{padding:2px\}/);
  assert.doesNotMatch(html, /@import|<link/);
});

test("외부 링크와 스크립트가 든 과거 버전은 빼고 폴더 안 그림은 파일에 넣는다", t => {
  const {project, run, preset} = fixture(t);
  preset("a", {
    html: page("<img src=\"판.svg\">")
              .replace("<head>", "<head><link rel=\"stylesheet\" href=\"https://fonts.example/a.css\">"),
    history: {
      "20261201T000000.html": page("<script>a()</script>"),
      "20261202T000000.html": page("<p>옛 화면</p>"),
    },
    files: {"판.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\"/>", ".draft.json": "{}"}
  });
  const [{path, notes}] = run(["import", project]).imported;
  assert.equal(notes.length, 3);
  const {html} = run(["html", path]);
  assert.match(html, /data:image\/svg\+xml;base64/);
  assert.doesNotMatch(html, /<link/);
  assert.deepEqual(run(["versions", "list", path]).files, ["20261202T000000.html"]);
});

test("다른 라이브러리의 문서를 같은 가상 폴더로 복사하고 자기 자신은 거절한다", t => {
  const {root, project, run, preset} = fixture(t);
  preset("a", {name: "버튼", folder: "메뉴"});
  run(["import", project]);
  const other = join(root, "다른 게임");
  mkdirSync(other);
  writeFileSync(join(other, ".webd-library"), "");
  const {imported} = run(["import", other, "--from", project]);
  assert.deepEqual(imported.map(item => item.path), [join(other, "버튼.jwebd")]);
  assert.deepEqual(JSON.parse(readFileSync(join(other, ".folders.json"), "utf8")).items, {"버튼.jwebd": "메뉴"});
  assert.ok(existsSync(join(project, "버튼.jwebd")));
  run(["import", other, "--from", other], 1);
});

test("스크립트가 그린 프리셋은 처음 화면으로 굳히고 옮길 수 없으면 건너뛴다", {timeout: 120000}, t => {
  if (!findBrowser()) return t.skip("브라우저 없음");
  const {project, run, preset} = fixture(t);
  preset("a", {name: "목록", html: page("<ul id=\"l\"></ul><script>l.innerHTML='<li>하나</li>'</script>")});
  preset("b", {name: "창", html: page("<iframe></iframe>")});
  const {imported, skipped} = run(["import", project]);
  assert.deepEqual(imported.map(item => item.name), ["목록"]);
  assert.deepEqual(skipped.map(item => item.name), ["창"]);
  assert.match(run(["html", imported[0].path]).html, /<li>하나<\/li>/);
});
