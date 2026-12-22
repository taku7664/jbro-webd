import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {save, reviewAction} from "../skills/webd-library/features/document/document-store.mjs";
import {revision as htmlHash} from "../skills/webd-library/features/comments/review.mjs";

const cliFile = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
const photo = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8uAAAAAASUVORK5CYII=";
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "preset-guides-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const lib = join(root, "library"), file = join(root, "input.html"), id = "study";
  const html = n => "<!doctype html><html><head><style>button{padding:" + n +
      "px}</style></head><body><button>보기</button></body></html>";
  function store(n, mode) {
    writeFileSync(file, html(n));
    return save(lib, {file, id, name: "기준 연구", mode});
  }
  const {dir} = store(1);
  const action = (group, method, data) => reviewAction(lib, id, group, method, data);
  const guide = (method, data) => action("guidelines", method, data);
  const versions = () => action("versions", "list");
  const current = () => guide("show");
  const mutate = (method, data) => guide(method, {revision: current().revision, ...data});
  return {root, lib, id, dir, file, html, store, action, guide, versions, current, mutate};
}
test("지침 판, 사진·요소 예시, HTML 저장·복원·AI 저장·정리는 독립적으로 유지된다", t => {
  const f = fixture(t);
  assert.deepEqual(f.guide("show", {version: "current"}).guidelines, {text: "", references: []});
  f.mutate("set", {text: "A"});
  const a = f.mutate("photo", {data: photo, label: "종이.png", note: "색은 제외"});
  f.store(2, "overwrite");
  assert.equal(f.versions().total, 1);
  const b = f.mutate("note", {ref: a.guidelines.references[0].id, note: "B 메모"});
  f.mutate("set", {text: "B"});
  assert.throws(() => f.guide("set", {text: "낡은 편집", revision: b.revision}), {status: 409});
  const atA = f.guide("show", {version: "current"});
  assert.equal(atA.guidelines.text, "A");
  assert.equal(atA.guidelines.references[0].note, "색은 제외");
  f.store(3);
  const fileA = f.versions().files[0];
  assert.deepEqual(f.guide("show", {version: fileA}).guidelines, atA.guidelines);
  const pinned = f.mutate("pin", {version: fileA, target: "button:1", note: "버튼 크기"});
  const ref = pinned.guidelines.references.at(-1);
  assert.equal(f.guide("example", {ref: ref.id}).html, f.html(2));
  save(f.lib, {id: f.id, file: join(f.dir, "history", fileA)});
  assert.equal(f.current().guidelines.text, "B");
  const count = f.versions().total;
  const htmlFile = join(f.dir, "component.html");
  const restoredHtml = readFileSync(htmlFile, "utf8");
  f.mutate("restore", {version: fileA, snapshot: atA.revision});
  assert.deepEqual(f.current().guidelines, atA.guidelines);
  assert.equal(f.versions().total, count);
  assert.equal(readFileSync(htmlFile, "utf8"), restoredHtml);
  const maps = f.action("comments", "targets");
  const t1 = f.action("comments", "add", {target: "button:1", baseHash: maps.hash, text: "크기 변경"}).thread;
  const info = f.action("comments", "show", {thread: t1.id});
  f.action("comments", "apply", {
    thread: t1.id,
    baseHash: info.hash,
    revision: t1.revision,
    text: "간격 반영",
    html: info.editingHtml.replace("2px", "4px")
  });
  assert.equal(f.versions().total, count + 1);
  assert.deepEqual(f.guide("show", {version: "current"}).guidelines, atA.guidelines);
  const afterAI = f.versions().files[0];
  const historic = f.guide("show", {version: afterAI}).guidelines;
  assert.equal(historic.text, "B");
  assert.equal(f.guide("example", {version: afterAI, ref: ref.id}).html, f.html(2));
  f.action("versions", "delete", {version: fileA});
  assert.equal(f.guide("example", {version: afterAI, ref: ref.id}).html, f.html(2));
  for (let i = 10; i < 32; i++)
    f.store(i);
  f.action("versions", "prune");
  assert.equal(f.versions().total, 20);
  const keep = f.guide("show", {version: f.versions().files[0]}).guidelines;
  f.mutate("remove", {ref: keep.references[0].id});
  assert.ok(existsSync(join(f.dir, keep.references[0].asset)));
  assert.match(f.action("comments", "show", {thread: t1.id}).thread.replies[0].before, /2px/);
});
test("이전 버전의 기록 없음과 빈 지침, 저장 복구, 현재 파일의 외부 변경을 구별한다", t => {
  const f = fixture(t);
  const metaFile = join(f.dir, "meta.json");
  const legacy = JSON.parse(readFileSync(metaFile, "utf8"));
  delete legacy.savedGuidelines;
  writeFileSync(metaFile, JSON.stringify(legacy));
  f.mutate("set", {text: "오늘 기준"});
  f.store(2);
  const old = f.versions().files[0];
  assert.equal(f.guide("show", {version: old}).guidelines, null);
  assert.throws(() => f.mutate("restore", {version: old}), {status: 404});
  const previous = JSON.parse(readFileSync(metaFile, "utf8"));
  const next = f.html(3), file = "2026-01-01T1200000900.html";
  const key = f.mutate("set", {text: "재시도 기준"}).revision;
  const meta = {...previous, versions: previous.versions + 1, savedGuidelines: {key, htmlHash: htmlHash(next)}};
  writeFileSync(join(f.dir, ".save-pending.json"), JSON.stringify({
    baseHash: htmlHash(f.html(2)),
    html: next,
    meta,
    historyFile: file,
    previousGuidelines: previous.savedGuidelines
  }));
  assert.equal(f.guide("show", {version: "current"}).guidelines.text, "재시도 기준");
  assert.equal(f.guide("show", {version: file}).guidelines.text, "오늘 기준");
  assert.equal(existsSync(join(f.dir, ".save-pending.json")), false);
  writeFileSync(join(f.dir, "component.html"), f.html(4));
  assert.equal(f.guide("show", {version: "current"}).guidelines, null);
});
test("CLI로 문서의 원문·사진을 저장하고 경합과 없는 파일을 식별한다", t => {
  const f = fixture(t);
  const file = join(f.root, "기준 연구.jwebd");
  const env = {...process.env, WEBD_HOME: join(f.root, "home")};
  const run = (code, ...args) => {
    const r = spawnSync(process.execPath, [cliFile, ...args, "--json"], {encoding: "utf8", env});
    assert.equal(r.status, code, r.stderr);
    return JSON.parse(code ? r.stderr : r.stdout);
  };
  run(0, "new", f.file, file);
  const text = "전투 HUD에서만 적용\r\n  원문 줄바꿈을 보존\r\n";
  const source = join(f.root, "지침.txt"), image = join(f.root, "참고.png");
  writeFileSync(source, text);
  writeFileSync(image, Buffer.from(photo, "base64"));
  const base = run(0, "guidelines", "show", file);
  const first = run(0, "guidelines", "set", file, "--file", source, "--revision", base.revision);
  run(0, "guidelines", "photo", file, "--file", image, "--note", "질감만", "--revision", first.revision);
  rmSync(image);
  const {guidelines} = run(0, "guidelines", "show", file);
  assert.equal(guidelines.text, text);
  assert.equal(guidelines.references[0].note, "질감만");
  const out = join(f.root, "꺼낸 사진.png"), ref = guidelines.references[0].id;
  run(0, "guidelines", "example", file, "--ref", ref, "--out", out);
  assert.equal(readFileSync(out).toString("base64"), photo);
  run(1, "guidelines", "example", file, "--ref", ref, "--out", out);
  run(3, "guidelines", "example", file, "--ref", "없음", "--out", join(f.root, "b.png"));
  run(2, "guidelines", "set", file, "--text", "X", "--revision", base.revision);
  run(3, "guidelines", "set", join(f.root, "없음.jwebd"), "--text", "X", "--revision", base.revision);
});
