import test from "node:test";
import assert from "node:assert/strict";
import fs, {mkdtempSync, writeFileSync, readFileSync, rmSync} from "node:fs";
import {syncBuiltinESMExports} from "node:module";
import {tmpdir} from "node:os";
import {basename, join} from "node:path";
import {save, reviewAction} from "../skills/webd-library/features/document/document-store.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "webd-review-test-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const lib = join(root, "library"), file = join(root, "source.html"), id = "review";
  writeFileSync(file, "<main><button>하나</button><button>둘</button></main>");
  const {dir} = save(lib, {file, id, name: "검토"});
  const read = () => readFileSync(join(dir, "component.html"), "utf8");
  return {
    lib,
    id,
    file,
    read,
    saveHtml(html, mode) {
      writeFileSync(file, html);
      return save(lib, {id, file, mode});
    },
    comments: (action, input) => reviewAction(lib, id, "comments", action, input),
    versions: (action, version) => reviewAction(lib, id, "versions", action, {version})
  };
}
test("읽은 뒤 추가된 조건을 오래된 AI 응답이 처리하지 않는다", t => {
  const f = fixture(t);
  const {thread, hash} = f.comments("add", {target: "button:1", text: "여백"});
  const before = f.read();
  f.comments("request", {thread: thread.id, text: "모바일만"});
  const input = {
    thread: thread.id,
    revision: thread.revision,
    baseHash: hash,
    text: "반영",
    html: before.replace("하나", "첫째")
  };
  assert.throws(() => f.comments("apply", input), e => e.status === 409);
  assert.equal(f.read(), before);
  assert.equal(f.versions("list").total, 1);
  const fresh = f.comments("show", {thread: thread.id}).thread;
  assert.equal(fresh.state, "pending");
  assert.deepEqual(fresh.replies.map(r => r.author), ["user"]);
  assert.equal(fresh.revision, thread.revision + 1);
  const updated = f.comments("show", {thread: thread.id});
  const result = f.comments("apply", {
    ...input,
    revision: fresh.revision,
    html: updated.editingHtml.replace("</head>", "<style>@media(max-width:600px){button{padding:2px}}</style></head>")
  });
  assert.equal(result.thread.state, "waiting");
  assert.equal(result.thread.revision, 3);
  assert.equal(f.versions("list").total, 2);
});
test("이전 형식 스레드도 현재 revision을 읽고 이후 요청을 보호한다", t => {
  const f = fixture(t);
  const {thread} = f.comments("add", {target: "button:1", text: "기존 의견"});
  const editing = f.comments("show", {thread: thread.id}).editingHtml;
  f.saveHtml(editing, "overwrite");
  const path = join(f.lib, f.id, ".comments.json"), old = JSON.parse(readFileSync(path, "utf8"));
  delete old[0].revision;
  delete old[0].binding;
  writeFileSync(path, JSON.stringify(old));
  const loaded = f.comments("show", {thread: thread.id});
  assert.equal(loaded.thread.revision, 1);
  assert.equal(loaded.thread.target, "button:1");
  f.comments("request", {thread: thread.id, text: "추가 조건"});
  assert.throws(
      () => f.comments(
          "apply",
          {thread: thread.id, baseHash: loaded.hash, revision: 1, html: editing.replace("하나", "셋"), text: "반영"}),
      e => e.status === 409);
});
test("첫 코멘트는 저장한 HTML과 초안의 기준 해시를 유지한다", t => {
  const f = fixture(t), before = f.read(), hash = f.comments("targets").hash;
  const draftPath = join(f.lib, f.id, ".draft.json");
  const draft = JSON.stringify({baseHash: hash, styles: ["button { color:red }"], body: "<section>편집 중</section>"});
  writeFileSync(draftPath, draft);
  const {thread} = f.comments("add", {target: "button:2", text: "검토"});
  assert.equal(f.read(), before);
  assert.equal(f.comments("list").hash, hash);
  assert.equal(readFileSync(draftPath, "utf8"), draft);
  assert.equal(f.versions("list").total, 1);
  assert.equal(f.comments("add", {target: "button:2", text: "재검토"}).thread.anchor, thread.anchor);
});
test("다른 스레드 생성은 기존 AI 요청을 무효화하지 않고 해당 요소 연결도 유지한다", t => {
  const f = fixture(t);
  const first = f.comments("add", {target: "button:1", text: "배경색"});
  const {editingHtml} = f.comments("show", {thread: first.thread.id});
  const second = f.comments("add", {target: "button:2", text: "글자색"});
  const html = editingHtml.replace("</head>", "<style>button{background:white}</style></head>");
  const input = {thread: first.thread.id, text: "배경 변경", baseHash: first.hash, html};
  assert.throws(() => f.comments("apply", input), e => e.status === 409);
  f.comments("apply", {...input, revision: first.thread.revision});
  assert.equal(f.comments("list", {state: "pending", target: "button:2"}).threads[0].id, second.thread.id);
});
test("외부 변경의 모호한 대상을 다시 연결하고 확인된 삭제만 표시한다", t => {
  const f = fixture(t);
  const {thread} = f.comments("add", {target: "button:2", text: "둘째"});
  const original = f.read();
  f.saveHtml(original.replace("둘", "셋"), "overwrite");
  const list = f.comments("list");
  assert.equal(list.threads[0].unresolved, true);
  assert.equal(list.threads[0].deleted, false);
  assert.throws(
      () => f.comments("apply", {thread: thread.id, revision: 1, baseHash: list.hash, html: original, text: "수정"}),
      /대상 확인/);
  const rebound = f.comments("rebind", {thread: thread.id, target: "button:1", baseHash: list.hash});
  assert.equal(rebound.thread.target, "button:1");
  assert.equal(rebound.thread.revision, 2);
  assert.equal(f.read().includes("data-webd-anchor"), false);
  writeFileSync(f.file, f.read().replace("<button>하나</button>", ""));
  save(f.lib, {id: f.id, file: f.file, mode: "new", targetMap: {"button:1": null, "button:2": "button:1"}});
  assert.equal(f.comments("list").threads[0].deleted, true);
  assert.equal(f.comments("show", {thread: thread.id}).thread.original, original);
});
test("같은 요소의 두 요청을 따로 적용·비교하고 재요청, 이동, 삭제, 이력 정리 후에도 추적한다", t => {
  const f = fixture(t);
  const first = f.comments("add", {target: "button:2", text: "여백"}).thread;
  const second = f.comments("add", {target: "button:2", text: "글자"}).thread;
  assert.equal(first.anchor, second.anchor);
  const start = f.read();
  const hash = () => f.comments("list").hash;
  const apply = (thread, html, baseHash = hash()) => f.comments(
      "apply", {thread, html, baseHash, revision: f.comments("show", {thread}).thread.revision, text: "반영"});
  const padded = f.comments("show", {thread: first.id}).editingHtml.replace("둘", " 여백 둘 ");
  const edited = padded.replace(" 여백 둘 ", " 여백 글자 ");
  assert.throws(() => apply(first.id, padded, "stale"), /변경/);
  apply(first.id, padded);
  assert.throws(() => apply(first.id, edited), /미처리/);
  assert.throws(() => apply(second.id, "<button>실패</button>"), /완성된/);
  assert.deepEqual(f.comments("list", {state: "pending"}).threads.map(t => t.id), [second.id]);
  apply(second.id, edited);
  assert.equal(f.comments("list", {state: "open"}).threads.length, 2);
  const thread = id => f.comments("show", {thread: id}).thread;
  assert.deepEqual(thread(second.id).replies.map(r => [r.before, r.after]), [[padded, edited]]);
  f.comments("request", {thread: first.id, text: "다시 조정"});
  apply(first.id, edited.replace("글자", "글자2"));
  f.comments("close", {thread: first.id});
  assert.deepEqual(f.comments("list", {state: "closed"}).threads.map(t => t.id), [first.id]);
  const moved = f.read()
                    .replace(/(<button>하나<\/button>)(<button[^>]+>.*?<\/button>)/, "$2$1")
                    .replace("<button data-", "<button class='new' data-");
  f.saveHtml(moved, "overwrite");
  assert.equal(f.comments("targets").targets.find(e => e.target === "button:1").anchor, first.anchor);
  f.saveHtml(moved.replace(/<button class='new'[^>]+>.*?<\/button>/, ""), "new");
  assert.equal(f.comments("list").threads[0].unresolved, true);
  const versions = f.versions("list");
  f.versions("delete", versions.files.at(-1));
  assert.equal(thread(first.id).replies[0].before, start);
  assert.equal(thread(first.id).original, start);
});
test("현재 버전을 포함한 19·20·21개 일괄 정리와 같은 시각의 연속 저장", t => {
  const f = fixture(t);
  for (let i = 2; i <= 21; i++) {
    f.saveHtml(f.read().replace("</body>", "<!--" + i + "--></body>"), "new");
    if (i < 19) continue;
    const before = f.versions("list");
    const result = f.versions("prune");
    assert.equal(result.total, Math.min(i, 20));
    assert.deepEqual(result.removed, i === 21 ? [before.files.at(-1)] : []);
    if (i === 21) assert.match(f.versions("show", before.files[0]).html, /<!--20-->/);
  }
  const before = f.versions("list");
  f.saveHtml(f.read().replace("</body>", "<!--22--></body>"), "new");
  assert.match(f.versions("show", f.versions("list").files[0]).html, /<!--21-->/);
  assert.deepEqual(f.versions("prune").removed, [before.files.at(-1)]);
});

test("AI 저장 도중 코멘트 기록이 실패해도 다음 요청에서 답글·버전 하나로 복구한다", t => {
  const f = fixture(t);
  const {thread, hash} = f.comments("add", {target: "button:1", text: "텍스트 수정"});
  const change = {
    thread: thread.id,
    revision: thread.revision,
    baseHash: hash,
    text: "반영",
    html: f.comments("show", {thread: thread.id}).editingHtml.replace("하나", "첫째")
  };
  // HTML과 버전을 다 쓴 뒤 코멘트 파일을 바꾸는 순간에 실패시킨다
  const {renameSync} = fs;
  t.after(() => {
    fs.renameSync = renameSync;
    syncBuiltinESMExports();
  });
  fs.renameSync = (from, to) => {
    if (basename(to) === ".comments.json") throw new Error("주입한 실패");
    renameSync(from, to);
  };
  syncBuiltinESMExports();
  assert.throws(() => f.comments("apply", change), /주입한 실패/);
  fs.renameSync = renameSync;
  syncBuiltinESMExports();
  const restored = f.comments("show", {thread: thread.id}).thread;
  assert.equal(restored.state, "waiting");
  assert.equal(restored.replies.length, 1);
  assert.match(restored.replies[0].diff, /\+ .*첫째/);
  assert.equal(f.versions("list").total, 2);
  assert.throws(() => f.comments("apply", change), /원본이 변경/);
  assert.equal(f.versions("list").total, 2);
});

test("여러 요소에 남긴 의견 한 건은 저장 뒤에도 각 대상에서 찾을 수 있다", t => {
  const f = fixture(t);
  const {thread} = f.comments(
      "add", {target: "button:1", additionalTargets: [{target: "button:2", label: "둘"}], text: "두 버튼 간격"});
  const shown = f.comments("show", {thread: thread.id});
  assert.equal(shown.editingHtml.match(/data-webd-anchor=/g).length, 2);
  f.saveHtml(shown.editingHtml, "overwrite");
  const found = f.comments("list", {target: "button:2"}).threads;
  assert.equal(found.length, 1);
  assert.equal(found[0].id, thread.id);
  assert.equal(found[0].additionalTargets[0].target, "button:2");
  assert.equal(found[0].unresolved, false);
  assert.throws(() => f.comments("add", {target: "button:1", additionalTargets: [{target: "button:1"}], text: "중복"}));
  assert.equal(f.comments("list").threads.length, 1);
});

test("문서 전체 코멘트는 요소 없이 추가·조회·적용·닫기하고 기존 요소 코멘트와 함께 쓴다", t => {
  const f = fixture(t);
  const path = join(f.lib, f.id, ".comments.json");
  const element = f.comments("add", {target: "button:1", text: "요소 의견"}).thread;
  // 예전 형식(scope 없음)으로 저장된 스레드는 그대로 요소 코멘트다.
  const stored = JSON.parse(readFileSync(path, "utf8"));
  assert.equal(stored[0].scope, undefined);
  const {thread, hash} = f.comments("add", {scope: "document", text: "전체 색감을 어둡게"});
  assert.equal(thread.scope, "document");
  assert.equal(thread.label, "문서 전체");
  assert.equal(thread.anchor, undefined);
  assert.equal(thread.target, undefined);
  assert.equal(thread.unresolved, false);
  assert.equal(thread.deleted, false);
  assert.deepEqual(f.comments("list", {scope: "document"}).threads.map(item => item.id), [thread.id]);
  assert.deepEqual(f.comments("list", {scope: "element"}).threads.map(item => item.id), [element.id]);
  assert.deepEqual(f.comments("list", {target: "button:1"}).threads.map(item => item.id), [element.id]);
  assert.equal(f.comments("list").threads.length, 2);
  assert.throws(() => f.comments("list", {scope: "page"}), {status: 400});
  assert.throws(() => f.comments("add", {scope: "document", target: "button:1", text: "둘 다"}), {status: 400});
  assert.throws(() => f.comments("add", {scope: "page", text: "잘못된 범위"}), {status: 400});
  assert.throws(() => f.comments("add", {text: "대상 없음"}), /--scope document/);
  assert.throws(
      () => f.comments("rebind", {thread: thread.id, target: "button:1", baseHash: hash}),
      /요소에 다시 연결하지 않습니다/);

  const shown = f.comments("show", {thread: thread.id});
  const html = shown.editingHtml.replace("</head>", "<style>main{gap:2px}</style></head>");
  const applied = f.comments(
      "apply", {thread: thread.id, revision: thread.revision, baseHash: shown.hash, text: "간격 반영", html});
  assert.equal(applied.thread.state, "waiting");
  assert.equal(applied.thread.scope, "document");
  const reply = f.comments("show", {thread: thread.id}).thread.replies[0];
  assert.equal(reply.anchor, undefined);
  assert.equal(reply.beforeTarget, undefined);
  assert.ok(reply.diff.includes("main{gap:2px}"));
  // 문서 전체 코멘트를 적용해도 요소 코멘트의 연결은 그대로다.
  assert.equal(f.comments("list", {target: "button:1"}).threads[0].unresolved, false);

  f.comments("close", {thread: thread.id});
  assert.deepEqual(f.comments("list", {state: "closed", scope: "document"}).threads.map(item => item.id), [thread.id]);
  assert.equal(f.comments("reopen", {thread: thread.id}).thread.state, "waiting");
  const listed = f.comments("list", {scope: "document"}).threads[0];
  assert.deepEqual(f.comments("close-selected", {threads: [{id: listed.id, revision: listed.revision}]}), {count: 1});
  // 문서를 다시 저장해도 문서 전체 코멘트에 요소 식별자를 붙이지 않는다.
  f.saveHtml(f.read().replace("하나", "첫째"), "overwrite");
  const after = JSON.parse(readFileSync(path, "utf8")).find(item => item.id === thread.id);
  assert.equal(after.anchor, undefined);
  assert.equal(f.comments("list", {scope: "document", state: "closed"}).threads[0].unresolved, false);
});
