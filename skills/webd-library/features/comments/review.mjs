import {targets, markTargets} from "../../ui/review-targets.mjs";
import {createHash, randomUUID} from "node:crypto";
import {existsSync, readFileSync, writeFileSync, renameSync, unlinkSync, readdirSync, mkdirSync} from "node:fs";
import {join} from "node:path";
import {lineDiff} from "./review-diff.mjs";

export const revision = html => createHash("sha256").update(html).digest("hex").slice(0, 16);
export function fail(message, status = 400) {
  throw Object.assign(new Error(message), {status});
}
const read = path => readFileSync(path, "utf8");
export function writeAtomic(path, content) {
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, content);
    renameSync(tmp, path);
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}
export function withPreset(lib, id, operation, recoverSave) {
  if (!id || !/^[^./\\:\x00-\x1f][^/\\:\x00-\x1f]*$/u.test(id) || !existsSync(join(lib, id, "meta.json")))
    fail("프리셋을 찾지 못했습니다.", 404);
  const dir = join(lib, id);
  const own = ".review-lock-" + process.pid + "-" + randomUUID();
  const lock = join(dir, own);
  writeFileSync(lock, "", {flag: "wx"});
  try {
    for (const name of readdirSync(dir)) {
      const owner = /^\.review-lock-(\d+)-[\da-f-]+$/.exec(name);
      if (!owner || name === own) continue;
      try {
        process.kill(Number(owner[1]), 0);
      } catch (error) {
        if (error.code === "ESRCH") {
          try {
            unlinkSync(join(dir, name));
          } catch (e) {
            if (e.code !== "ENOENT") throw e;
          }
          continue;
        }
      }
      fail("다른 저장 작업이 진행 중입니다. 다시 실행하세요.", 409);
    }
    if (recoverSave) recoverSave(dir);
    const pending = join(dir, ".review-pending.json");
    if (existsSync(pending)) {
      const record = JSON.parse(read(pending));
      const hash = revision(read(join(dir, "component.html")));
      if (hash === record.after)
        writeAtomic(join(dir, ".comments.json"), JSON.stringify(record.threads));
      else if (hash !== record.before)
        fail("보류 중인 코멘트와 현재 파일이 충돌합니다.", 409);
      unlinkSync(pending);
    }
    return operation(dir);
  } finally {
    unlinkSync(lock);
  }
}

function currentTarget(thread, elements, hash) {
  const matches = elements.filter(el => el.anchor === thread.anchor);
  if (matches.length === 1) return matches[0];
  if (!matches.length && thread.binding?.hash === hash) {
    return elements.find(el => !el.anchor && el.target === thread.binding.target);
  }
}

// 문서 전체 코멘트(scope "document")는 요소에 묶이지 않는다. 예전 데이터에는 scope가 없고 모두 요소 코멘트다.
export const DOCUMENT_SCOPE = "document";
export const DOCUMENT_LABEL = "문서 전체";
const isDocument = thread => thread.scope === DOCUMENT_SCOPE;
function targetBindings(thread) {
  return isDocument(thread) ? [] : [thread, ...(thread.additionalTargets || [])];
}

function anchoredHtml(html, bindings) {
  for (const [element, anchor] of bindings.sort((a, b) => b[0].offset - a[0].offset)) {
    html = html.slice(0, element.offset) + " data-webd-anchor=\"" + anchor + "\"" + html.slice(element.offset);
  }
  return html;
}

// 구조 편집기는 이동이 반영된 대응표를 보낸다. 외부 저장은 본문이 그대로일 때만 순번을 재사용한다.
export function bindOnSave(dir, previous, next, mapping) {
  const path = join(dir, ".comments.json");
  if (!existsSync(path) || (!mapping && previous === next)) return next;
  const threads = JSON.parse(read(path)), hash = revision(previous);
  const body = html => {
    const el = targets(html).find(candidate => candidate.tag === "body");
    return el && html.slice(el.offset);
  };
  const elements = targets(next), bindings = new Map();
  const present = new Set(elements.map(el => el.anchor).filter(Boolean));
  // AI가 읽어 둔 편집용 HTML에는 먼저 달린 의견의 식별자만 있을 수 있다.
  // 동일한 표시를 이전 본문에 적용해 비교해야 뒤늦게 달린 다른 의견도 보존된다.
  const oldElements = targets(previous), comparable = new Map();
  for (const thread of threads.flatMap(targetBindings)) {
    const old = currentTarget(thread, oldElements, hash);
    if (old && !old.anchor && present.has(thread.anchor)) comparable.set(old, thread.anchor);
  }
  const oldBody = body(anchoredHtml(previous, [...comparable]));
  const unchangedBody = oldBody != null && oldBody === body(next);
  for (const t of threads.flatMap(targetBindings)) {
    if (t.binding?.hash !== hash || present.has(t.anchor)) continue;
    const destination = mapping ? mapping[t.binding.target] : unchangedBody && t.binding.target;
    const el = elements.find(el => el.target === destination);
    if (el && !el.anchor && el.tag === t.binding.tag) bindings.set(el, t.anchor);
  }
  return anchoredHtml(next, [...bindings]);
}

// 삭제 명령의 근거는 해당 HTML 버전과 함께 저장한다. 같은 태그가 남아도 원본과 복제본을 구별한다.
export function deletedAnchorsOnSave(dir, previous, next, mapping, known = []) {
  const removed = new Set(known);
  const path = join(dir, ".comments.json");
  if (mapping && Object.values(mapping).includes(null) && existsSync(path)) {
    const elements = targets(previous), hash = revision(previous);
    for (const thread of JSON.parse(read(path)).flatMap(targetBindings)) {
      const el = currentTarget(thread, elements, hash);
      if (el && mapping[el.target] === null) removed.add(thread.anchor);
    }
  }
  if (removed.size)
    for (const el of targets(next))
      removed.delete(el.anchor);
  return [...removed];
}

export function comments(dir, action, input = {}, commit) {
  const path = join(dir, ".comments.json"), component = join(dir, "component.html");
  const threads = existsSync(path) ? JSON.parse(read(path)) : [];
  if (action === "waiting-count") return {count: threads.filter(t => t.state === "waiting").length};
  const html = read(component), hash = revision(html);
  const elements = targets(html);
  const snapshots = join(dir, ".comment-snapshots");
  function snapshot(content) {
    const key = createHash("sha256").update(content).digest("hex");
    mkdirSync(snapshots, {recursive: true});
    const file = join(snapshots, key + ".html");
    if (!existsSync(file)) writeAtomic(file, content);
    return key;
  }
  function snapshotHtml(key) {
    if (!/^[0-9a-f]{64}$/.test(key)) fail("이전 화면 참조가 올바르지 않습니다.");
    return read(join(snapshots, key + ".html"));
  }
  for (const t of threads)
    t.revision ??= 1;
  const confirmedDeleted = new Set(JSON.parse(read(join(dir, "meta.json"))).deletedReviewAnchors);
  if (action === "targets") {
    const result = {hash, targets: elements.map(({offset, ...e}) => e)};
    if (input.map) result.mappingHtml = markTargets(html, "data-webd-target-index");
    return result;
  }
  const summary = (t, documentElements = elements, documentHash = hash) => {
    if (isDocument(t))
      return {
        ...t,
        original: undefined,
        replies: t.replies.map(({before, after, ...r}) => before ? {...r, changed: true} : r),
        deleted: false,
        unresolved: false
      };
    const el = currentTarget(t, documentElements, documentHash);
    const deleted = !el && confirmedDeleted.has(t.anchor);
    return {
      ...t,
      original: undefined,
      replies: t.replies.map(({before, after, ...r}) => before ? {...r, changed: true} : r),
      additionalTargets: t.additionalTargets?.map(
          binding => ({...binding, target: currentTarget(binding, documentElements, documentHash)?.target})),
      target: el?.target,
      deleted,
      unresolved: !el && !deleted ||
          Boolean(t.additionalTargets?.some(binding => !currentTarget(binding, documentElements, documentHash)))
    };
  };
  if (action === "list") {
    if (input.state && !["open", "pending", "waiting", "closed"].includes(input.state))
      fail("상태는 open/pending/waiting/closed 중 하나입니다.");
    if (input.order && !["asc", "desc"].includes(input.order)) fail("정렬은 asc 또는 desc입니다.");
    if (input.scope && !["document", "element"].includes(input.scope)) fail("범위는 document 또는 element입니다.");
    const list = threads.filter(
        t => (!input.state || t.state === input.state || (input.state === "open" && t.state !== "closed")) &&
            (!input.scope || isDocument(t) === (input.scope === DOCUMENT_SCOPE)) &&
            (!input.target ||
             targetBindings(t).some(
                 binding => binding.anchor === input.target ||
                     currentTarget(binding, elements, hash)?.target === input.target)));
    list.sort((a, b) => a.updated.localeCompare(b.updated));
    if (input.order !== "asc") list.reverse();
    return {hash, threads: list.map(thread => summary(thread))};
  }
  if (action === "close-selected") {
    if (!Array.isArray(input.threads) || !input.threads.length) fail("닫을 코멘트를 선택하세요.");
    const byId = new Map(threads.map(t => [t.id, t]));
    const selected = new Set();
    for (const item of input.threads) {
      const thread = byId.get(item?.id);
      if (!thread || thread.state === "closed" || thread.revision !== item.revision)
        fail("선택한 코멘트가 변경되었습니다. 다시 확인하세요.", 409);
      selected.add(thread);
    }
    const now = new Date().toISOString();
    for (const thread of selected) {
      thread.state = "closed";
      thread.revision++;
      thread.updated = now;
    }
    writeAtomic(path, JSON.stringify(threads));
    return {count: selected.size};
  }
  const t = threads.find(t => t.id === input.thread);
  if (action !== "add" && !t) fail("코멘트를 찾지 못했습니다.", 404);
  function editingHtml() {
    const bindings = new Map();
    for (const thread of threads.flatMap(targetBindings)) {
      const el = currentTarget(thread, elements, hash);
      if (el && !el.anchor) bindings.set(el, thread.anchor);
    }
    return anchoredHtml(html, [...bindings]);
  }
  if (action === "show") {
    const replies = t.replies.map(r => {
      if (r.author !== "ai" || !r.before) return r;
      const before = snapshotHtml(r.before), after = snapshotHtml(r.after);
      return {...r, before, after, diff: lineDiff(before, after)};
    });
    return {hash, editingHtml: editingHtml(), thread: {...summary(t), original: snapshotHtml(t.original), replies}};
  }
  const now = new Date().toISOString(), text = String(input.text ?? "").trim();
  if (["apply", "add", "request", "reply"].includes(action) && !text) fail("코멘트 또는 답글 내용이 필요합니다.");
  if ((action === "apply" || input.baseHash) && input.baseHash !== hash)
    fail("원본이 변경되었습니다. 다시 조회하세요.", 409);
  let next = html, changed = t;
  if (action === "add" && input.scope != null && input.scope !== DOCUMENT_SCOPE && input.scope !== "element")
    fail("범위는 document 또는 element입니다.");
  if (action === "add" && input.scope === DOCUMENT_SCOPE) {
    if (input.target || input.additionalTargets?.length) fail("문서 전체 코멘트에는 요소 대상을 함께 줄 수 없습니다.");
    changed = {
      id: randomUUID(),
      revision: 1,
      scope: DOCUMENT_SCOPE,
      label: DOCUMENT_LABEL,
      text,
      original: snapshot(html),
      state: "pending",
      created: now,
      updated: now,
      replies: []
    };
    threads.push(changed);
  } else if (action === "rebind" && isDocument(t))
    fail("문서 전체 코멘트는 요소에 다시 연결하지 않습니다.");
  else if (action === "add" || action === "rebind") {
    if (action === "rebind" && input.baseHash !== hash) fail("현재 판을 다시 조회하세요.", 409);
    function bind(item) {
      const el = elements.find(e => e.target === item.target);
      if (!el) fail("요소 위치를 찾지 못했습니다.");
      if (el.anchor && elements.filter(e => e.anchor === el.anchor).length !== 1)
        fail("같은 요소 식별자가 여러 개입니다.");
      const previous =
          threads.flatMap(targetBindings).find(entry => currentTarget(entry, elements, hash)?.target === el.target);
      return {
        anchor: el.anchor || previous?.anchor || randomUUID(),
        binding: {hash, target: el.target, tag: el.tag},
        label: item.label || el.target
      };
    }
    if (!input.target)
      fail(
          action === "add" ? "요소 대상(--target)이나 문서 전체 범위(--scope document)를 지정하세요." :
                             "요소 대상(--target)을 지정하세요.");
    const {anchor, binding} = bind(input);
    const el = elements.find(element => element.target === input.target);
    const extras = input.additionalTargets || [];
    if (!Array.isArray(extras) ||
        new Set([input.target, ...extras.map(item => item?.target)]).size !== extras.length + 1)
      fail("요소 대상을 확인하세요.");
    const additionalTargets = extras.map(bind);
    if (action === "add") {
      changed = {
        id: randomUUID(),
        revision: 1,
        anchor,
        binding,
        originalTarget: el.target,
        label: input.label || el.target,
        text,
        original: snapshot(html),
        state: "pending",
        created: now,
        updated: now,
        replies: []
      };
      if (additionalTargets.length) changed.additionalTargets = additionalTargets;
      threads.push(changed);
    } else {
      t.originalAnchor ??= t.anchor;
      t.additionalTargets = additionalTargets;
      t.anchor = anchor;
      t.binding = binding;
      t.label = input.label || el.target;
    }
  } else if (action === "close" || action === "reopen") {
    if (input.revision != null && String(input.revision) !== String(t.revision))
      fail("코멘트가 변경되었습니다. 다시 확인하세요.", 409);
    if (action === "close")
      t.state = "closed";
    else {
      if (t.state !== "closed") fail("이미 열린 코멘트입니다.", 409);
      t.state = t.replies.at(-1)?.author === "ai" ? "waiting" : "pending";
    }
  } else if (action === "request") {
    if (t.state === "closed") fail("닫힌 코멘트입니다.");
    t.replies.push({at: now, author: "user", text});
    t.state = "pending";
  } else if (action === "reply") {
    // 화면을 바꾸지 않는 AI 답글(질문에 대한 답, 확인 요청). 사용자가 확인하도록 확인 대기로 둔다.
    if (t.state === "closed") fail("닫힌 코멘트입니다.");
    if (input.revision != null && String(input.revision) !== String(t.revision))
      fail("코멘트가 변경되었습니다. 최신 요청과 revision을 다시 조회하세요.", 409);
    t.replies.push({at: now, author: "ai", text});
    t.state = "waiting";
  } else if (action === "apply") {
    if (String(input.revision) !== String(t.revision))
      fail("코멘트가 변경되었습니다. 최신 요청과 revision을 다시 조회하세요.", 409);
    if (t.state !== "pending") fail("미처리 코멘트만 수정할 수 있습니다.", 409);
    if (targetBindings(t).some(binding => !currentTarget(binding, elements, hash)))
      fail("대상 확인이 필요합니다. 현재 요소에 다시 연결하세요.", 409);
    if (typeof input.html !== "string" || !/<html[\s>]/i.test(input.html)) fail("완성된 HTML 문서가 필요합니다.");
    if (input.html === html) fail("변경된 HTML이 필요합니다.");
    next = bindOnSave(dir, html, input.html);
    if (next === html || editingHtml() === next) fail("변경된 HTML이 필요합니다.");
    t.replies.push({
      at: now,
      author: "ai",
      text,
      ...(isDocument(t) ? {} : {anchor: t.anchor, beforeTarget: currentTarget(t, elements, hash)?.target}),
      before: snapshot(html),
      after: snapshot(next)
    });
    t.state = "waiting";
  } else
    fail("코멘트 작업은 targets/list/show/add/apply/reply/request/rebind/close/reopen 중 하나입니다.");
  if (action !== "add") changed.revision++;
  changed.updated = now;
  if (next !== html) {
    const pending = join(dir, ".review-pending.json");
    writeAtomic(pending, JSON.stringify({before: hash, after: revision(next), threads}));
    commit(next, "new");
    writeAtomic(path, JSON.stringify(threads));
    unlinkSync(pending);
  } else
    writeAtomic(path, JSON.stringify(threads));
  const nextHash = revision(next);
  return {hash: nextHash, thread: summary(changed, next === html ? elements : targets(next), nextHash)};
}

export function versions(dir, action, file) {
  const hist = join(dir, "history");
  const meta = JSON.parse(read(join(dir, "meta.json")));
  const files = existsSync(hist) ? readdirSync(hist).filter(f => /^[^./\\]+\.html$/i.test(f)) : [];
  files.sort((a, b) => b.replace(/\.html$/, "").localeCompare(a.replace(/\.html$/, ""), "en", {numeric: true}));
  if (action === "list") return {current: meta.updatedAt, total: files.length + 1, files};
  function removeVersion(name) {
    unlinkSync(join(hist, name));
    const snapshot = join(dir, ".guidelines", "versions", name + ".json");
    if (existsSync(snapshot)) unlinkSync(snapshot);
  }
  if (action === "prune") {
    const removed = files.slice(19);
    for (const name of removed)
      removeVersion(name);
    return {removed, total: files.length + 1 - removed.length};
  }
  if (!files.includes(file)) fail("구버전을 찾지 못했습니다.", 404);
  if (action === "show") return {file, html: read(join(hist, file))};
  if (action === "delete") {
    removeVersion(file);
    return {removed: [file], total: files.length};
  }
  fail("버전 작업은 list/show/delete/prune 중 하나입니다.");
}
