// 홈 서버: 라이브러리 문서 목록, 가상 폴더(만들기·이름 바꾸기·지우기), 문서 옮기기·이름 바꾸기·복제·휴지통, 편집기 열기.
// 문서 파일은 폴더 작업으로 움직이지 않고 .folders.json만 바뀐다.
import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

import {fileURLToPath} from "node:url";
import {startHome} from "../skills/webd-library/scripts/home-server.mjs";
import {blankDocument} from "../skills/webd-library/features/document/document-session.mjs";

async function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-home-"));
  const before = process.env.WEBD_HOME;
  process.env.WEBD_HOME = join(root, "home");
  const lib = join(root, "라이브러리");
  const home = await startHome({lib});
  t.after(async () => {
    await home.close();
    if (before === undefined) delete process.env.WEBD_HOME;
    else process.env.WEBD_HOME = before;
    rmSync(root, {recursive: true, force: true});
  });
  const origin = new URL(home.url).origin;
  async function call(path, body, status = 200) {
    const r = await fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: {"x-webd-token": home.token, "content-type": "application/json"},
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await r.json();
    assert.equal(r.status, status, JSON.stringify(data));
    return data;
  }
  const folders = () => JSON.parse(readFileSync(join(lib, ".folders.json"), "utf8"));
  return {lib, home, origin, call, folders};
}

test("가상 폴더 작업은 문서 파일을 움직이지 않고 폴더 배정만 바꾼다", async t => {
  const {lib, call, folders} = await fixture(t);
  await blankDocument(join(lib, "버튼.jwebd"));
  await call("/api/folders/add", {path: "브랜드/기본"});
  await call("/api/docs/move", {rels: ["버튼.jwebd"], folder: "브랜드/기본"});
  assert.deepEqual(folders().items, {"버튼.jwebd": "브랜드/기본"});
  await call("/api/folders/rename", {from: "브랜드", to: "제품"});
  assert.deepEqual(folders(), {version: 2, folders: ["제품", "제품/기본"], items: {"버튼.jwebd": "제품/기본"}});
  await call("/api/folders/remove", {path: "제품/기본"});
  assert.deepEqual(folders().items, {"버튼.jwebd": "제품"});
  assert.deepEqual(readdirSync(lib).filter(name => !name.startsWith(".")), ["버튼.jwebd"]);
  await call("/api/docs/move", {rels: ["버튼.jwebd"], folder: "없는 폴더"}, 404);
});

test("문서 이름 바꾸기·복제·휴지통은 폴더를 따라가고 라이브러리 밖 경로는 거절한다", async t => {
  const {lib, call, folders} = await fixture(t);
  await blankDocument(join(lib, "카드.jwebd"));
  await call("/api/folders/add", {path: "UI"});
  await call("/api/docs/move", {rels: ["카드.jwebd"], folder: "UI"});
  const {rel} = await call("/api/docs/rename", {rel: "카드.jwebd", name: "상품 카드"});
  assert.equal(rel, "상품 카드.jwebd");
  const copy = await call("/api/docs/duplicate", {rel});
  assert.deepEqual(folders().items, {"상품 카드.jwebd": "UI", [copy.rel]: "UI"});
  await call("/api/docs/remove", {rels: [copy.rel]});
  assert.ok(!existsSync(join(lib, copy.rel)));
  assert.deepEqual(folders().items, {"상품 카드.jwebd": "UI"});
  const made = await call("/api/docs/new", {name: "새 화면", folder: "UI"});
  assert.equal(folders().items[made.rel], "UI");
  const {docs} = await call("/api/library");
  assert.deepEqual(docs.map(doc => [doc.rel, doc.folder]).sort(), [["상품 카드.jwebd", "UI"], ["새 화면.jwebd", "UI"]]);
  writeFileSync(join(lib, "..", "밖.jwebd"), "x");
  await call("/api/docs/rename", {rel: "../밖.jwebd", name: "안"}, 400);
  await call("/api/docs/open", {rel: ".trash/x.jwebd"}, 400);
});

test("문서를 열면 편집기 주소를 주고, 이름을 바꾸면 예전 편집기를 닫는다", async t => {
  const {lib, call} = await fixture(t);
  await blankDocument(join(lib, "시작.jwebd"));
  const first = await call("/api/docs/open", {rel: "시작.jwebd"});
  assert.equal((await call("/api/docs/open", {rel: "시작.jwebd"})).url, first.url, "같은 문서는 같은 편집기");
  assert.equal((await fetch(first.url)).status, 200);
  await call("/api/docs/rename", {rel: "시작.jwebd", name: "처음"});
  await assert.rejects(fetch(first.url));
  const next = await call("/api/docs/open", {rel: "처음.jwebd"});
  assert.notEqual(next.url, first.url);
});

test("토큰 없이는 목록과 작업 요청을 거절한다", async t => {
  const {origin} = await fixture(t);
  assert.equal((await fetch(origin + "/")).status, 403);
  assert.equal((await fetch(origin + "/api/library")).status, 403);
});

test("folder 명령은 홈과 같은 가상 폴더 파일을 고치고 라이브러리 밖 문서·없는 폴더는 거절한다", async t => {
  const {lib, folders} = await fixture(t);
  const {spawnSync} = await import("node:child_process");
  const cli = new URL("../skills/webd-library/scripts/library.mjs", import.meta.url);
  const run = (args, code = 0) => {
    const r = spawnSync(process.execPath, [fileURLToPath(cli), ...args, "--json"],
                        {encoding: "utf8", env: {...process.env, WEBD_STUDIO: lib}});
    assert.equal(r.status, code, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : null;
  };
  await blankDocument(join(lib, "표.jwebd"));
  run(["folder", "add", "데이터/표"]);
  assert.deepEqual(run(["folder", "move", join(lib, "표.jwebd"), "데이터/표"]).moved, [{rel: "표.jwebd", folder: "데이터/표"}]);
  run(["folder", "rename", "데이터", "자료"]);
  assert.deepEqual(folders().items, {"표.jwebd": "자료/표"});
  assert.deepEqual(run(["folder", "list"]).folders, ["자료", "자료/표"]);
  run(["folder", "move", join(lib, "표.jwebd"), "없음"], 3);
  run(["folder", "move", join(lib, "..", "밖.jwebd"), ""], 3);
  run(["folder", "add", "자료"], 1);
  run(["folder", "remove", "자료/표"]);
  assert.deepEqual(folders().items, {"표.jwebd": "자료"});
  run(["folder", "move", join(lib, "표.jwebd"), ""]);
  assert.deepEqual(folders().items, {});
});
