// 폴더 아래의 .jwebd를 찾고 거르는 규칙과 CLI list.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

import {queryDocuments} from "../skills/webd-library/features/document/document-list.mjs";

const CLI = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
const entry = (path, name, category, created, updated, rest = {}) =>
    ({path, name, description: "", category, tags: [], createdAt: created, updatedAt: updated, ...rest});
const SAMPLE = [
  entry("a", "나 버튼", "button", "2026-09-02T10:00:00+09:00", "2026-11-01T10:00:00+09:00", {tags: ["cta"]}),
  entry("b", "가 히어로", "hero", "2026-10-15T10:00:00+09:00", "2026-10-15T10:00:00+09:00", {description: "커피"}),
  entry("c", "다 표", "table", "2026-11-05T10:00:00+09:00", "2026-11-06T10:00:00+09:00", {tags: ["cta", "가격"]})
];
const found = options => queryDocuments(SAMPLE, options).map(item => item.path).join("");

test("기본은 최근에 저장한 것부터이고, 정렬·순서를 바꿀 수 있다", () => {
  assert.equal(found(), "cba");
  assert.equal(found({order: "asc"}), "abc");
  assert.equal(found({sort: "updated"}), "cab");
  assert.equal(found({sort: "name"}), "bac");
  assert.equal(found({sort: "category"}), "abc");
});

test("기간은 정렬 기준 날짜로, 나머지는 값과 글자로 거른다", () => {
  assert.equal(found({since: "2026-10-01"}), "cb");
  assert.equal(found({sort: "updated", since: "2026-11-01", until: "2026-11-01"}), "a");
  assert.equal(found({category: "hero"}), "b");
  assert.equal(found({tag: "cta"}), "ca");
  assert.equal(found({q: "커피"}), "b");
  for (const options of [{sort: "size"}, {since: "2026/10/01"}, {category: "widget"}, {kind: "x"}])
    assert.throws(() => queryDocuments(SAMPLE, options), error => error.code === 1);
});

test("CLI list는 하위 폴더까지 찾고 점 폴더는 빼며 읽지 못한 파일을 따로 알린다", t => {
  const root = mkdtempSync(join(tmpdir(), "webd-list-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const env = {...process.env, WEBD_HOME: join(root, ".home")};
  const run = (...args) => spawnSync(process.execPath, [CLI, ...args, "--json"], {encoding: "utf8", env});
  const html = join(root, "원본.html");
  writeFileSync(html, "<button>확인</button>");
  for (const folder of ["버튼", ".trash"])
    mkdirSync(join(root, folder), {recursive: true});
  const file = join(root, "버튼", "확인.jwebd");
  const created = run("new", html, file, "--category", "button", "--kind", "component", "--tags", "주요,확인");
  assert.equal(created.status, 0, created.stderr);
  assert.equal(run("new", html, join(root, ".trash", "버린 것.jwebd")).status, 0);
  writeFileSync(join(root, "깨짐.jwebd"), "broken");

  const {items, broken} = JSON.parse(run("list", root).stdout);
  assert.deepEqual(
      items.map(({path, name, category, tags}) => ({path, name, category, tags})),
      [{path: file, name: "확인", category: "button", tags: ["주요", "확인"]}]);
  assert.deepEqual(broken.map(item => item.path), [join(root, "깨짐.jwebd")]);
  assert.deepEqual(JSON.parse(run("list", root, "--tag", "없음").stdout).items, []);
  assert.equal(run("list", join(root, "없음")).status, 3);
});
