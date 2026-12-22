// history.mjs — 편집기 실행 취소·다시 실행 기록. H2A 편집기가 쓴다.
//
// createHistory({apply, limit, notify})   기록 엔진. 칸(entry) 하나를 apply(entry, 방향)로 적용하고, apply가 돌려준
//     칸(반대 방향으로 되돌릴 칸)을 다른 줄로 옮긴다. 상태 칸(바꾸기 전 상태)·명령 칸({undo, redo}) 어느 쪽이든 된다.
//     record(entry, {group, scope, merge})  새 칸. 다시 실행 줄을 비운다. group이 직전 칸과 같으면(scope도 같으면) 새 칸을
//         만들지 않고 merge(직전, 새 것)로 합친다(merge가 없으면 직전 칸을 그대로 둔다 = 묶음의 맨 처음 상태로 돌아간다).
//     run("undo"|"redo")  apply가 값을 바로 돌려주면 그 자리에서 끝나고, Promise면 끝날 때까지 busy다(그동안 온 run은 기다린다).
//     setMark()·changes(scope)  저장한 시점 표시와, 그 뒤의 편집 수. limit을 넘으면 가장 오래된 칸을 버린다.
// editHistory(notify, {limit})  명령 칸 기록: push(undo, redo, group, scope) · record(before, after, restore).
//     record는 포인터를 누르고 떼기까지(제스처 하나)의 바꿈을 한 칸으로 묶는다.
// historyKey(e)  Ctrl(⌘)+Z → "undo", Ctrl+Shift+Z·Ctrl+Y → "redo". Alt가 같이 눌렸거나 한글 조합 중이면 undefined.
// typing(target)  입력란에서 고치던 글자가 아직 확정(change·포커스 잃음)되지 않았는가. 그 칸은 자기 되돌리기를 쓴다.
// dialogHistory(dialog, {read, restore, blocked, fail, buttons, signal})  대화상자 초안 기록. 대화상자 안 바꿈을 read()로 잡아 쌓는다.
//     buttons: {undo, redo} 버튼(도구가 만들어 놓는다. 누르면 실행되고 쓸 수 없으면 disabled).
//     signal: 이번에 연 대화상자의 세션. 주면 signal이 끊길 때 등록을 떼고, 없으면 다음 close에 뗀다. 닫은 직후 다시 여는
//         창은 signal을 넘긴다(늦게 도착한 앞선 close가 새 세션의 단축키를 떼지 않게).

let gesture = null;
const composing = new WeakSet();
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => { gesture = Symbol(); }, true);
  for (const type of ["pointerup", "pointercancel", "blur"])
    window.addEventListener(type, () => { gesture = null; });
  document.addEventListener("input", (e) => {
    if (e.target.matches?.("textarea,input:not([type]),input[type=text],input[type=search],input[type=number]") ||
        e.target.isContentEditable)
      composing.add(e.target);
  }, true);
  for (const type of ["change", "focusout"])
    document.addEventListener(type, (e) => composing.delete(e.target), true);
}

/** 지금 포인터 제스처(누르고 떼기까지)의 표. 누르고 있지 않으면 null. */
export const currentGesture = () => gesture;

export function historyKey(e) {
  if (e.altKey || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
  const k = e.key.toLowerCase();
  if (k === "z") return e.shiftKey ? "redo" : "undo";
  if (k === "y" && !e.shiftKey) return "redo";
}

export function typing(target) {
  return composing.has(target);
}

export function createHistory({apply, limit = 100, notify = () => {}} = {}) {
  const past = [], future = [];
  let busy = false, ongoing = null;
  // 저장한 시점의 past 길이. 실행 취소로 그보다 앞으로 간 뒤 새로 편집하면 돌아갈 수 없어 -1로 둔다.
  let mark = 0;
  function clear() {
    past.length = future.length = 0;
    mark = 0;
    notify();
  }
  function record(entry, {group = null, scope = null, merge = null} = {}) {
    if (past.length < mark) mark = -1;
    const last = past.at(-1);
    if (group != null && last?.group === group && last.scope === scope) {
      if (merge) last.entry = merge(last.entry, entry);
    } else {
      past.push({entry, group, scope});
      if (past.length > limit) {
        past.shift();
        if (mark > 0) mark--;
      }
    }
    future.length = 0;
    notify();
  }
  /** 지금 상태를 저장 시점으로 둔다. */
  function setMark() {
    mark = past.length;
  }
  /** 저장 시점과 지금 사이의 편집 수(scope가 같은 칸만). 같은 묶음은 하나로 센다. */
  function changes(scope) {
    const same = (list) => list.filter((item) => item.scope === scope).length;
    if (mark < 0) return same(past);
    if (past.length >= mark) return same(past.slice(mark));
    return same(future.slice(future.length - (mark - past.length)));
  }
  function can(dir) {
    return !busy && !!(dir === "undo" ? past : future).length;
  }
  function run(dir) {
    if (ongoing) return ongoing.then(() => run(dir));
    if (!can(dir)) return Promise.resolve();
    const [src, dst] = dir === "undo" ? [past, future] : [future, past];
    const item = src.at(-1);
    // 적용하는 동안 새 칸이 기록될 수 있으므로 맨 위가 아니라 꺼낸 그 칸을 뺀다.
    const move = (back) => {
      const at = src.lastIndexOf(item);
      if (at >= 0) src.splice(at, 1);
      dst.push({...item, entry: back});
    };
    busy = true;
    notify();
    let result;
    try {
      result = apply(item.entry, dir);
    } catch (error) {
      busy = false;
      notify();
      throw error;
    }
    if (typeof result?.then !== "function") {
      move(result);
      busy = false;
      notify();
      return Promise.resolve();
    }
    ongoing = result.then(move);
    return ongoing.finally(() => {
      ongoing = null;
      busy = false;
      notify();
    });
  }
  return {
    record,
    run,
    can,
    clear,
    setMark,
    changes,
    get busy() {
      return busy;
    },
    get size() {
      return {past: past.length, future: future.length};
    },
  };
}

/** 명령 칸 기록. 칸은 {undo(), redo()}이고 되돌린 뒤에도 같은 칸이 다른 줄로 옮겨 간다(명령은 마이크로태스크에서 실행). */
export function editHistory(notify = () => {}, {limit = 150} = {}) {
  const h =
      createHistory({limit, notify, apply: (cmd, dir) => Promise.resolve().then(() => cmd[dir]()).then(() => cmd)});
  const merge = (last, next) => ({...last, redo: next.redo});
  function push(undo, redo, group = null, scope = null) {
    h.record({undo, redo}, {group, scope, merge});
  }
  function record(before, after, restore) {
    if (before === after) return;
    push(() => restore(before), () => restore(after), gesture, restore);
  }
  return {
    can: h.can,
    run: h.run,
    record,
    push,
    clear: h.clear,
    setMark: h.setMark,
    changes: h.changes,
    get busy() {
      return h.busy;
    },
  };
}

// 대화상자 작업은 초안이다. 안에서 바꾼 것은 대화상자 안에서만 되돌리고, 적용을 누르면 문서 편집 하나가 된다.
export function dialogHistory(dialog, {read, restore, blocked = () => false, fail, buttons = {}, signal} = {}) {
  const journal = editHistory(sync);
  function sync() {
    for (const [dir, button] of Object.entries(buttons))
      button.disabled = blocked() || !journal.can(dir);
  }
  let previous = read?.(), active = true, replaying = false;
  const abort = new AbortController(), opts = {signal: abort.signal, capture: true};
  function capture() {
    if (!active || !read || replaying || journal.busy) return;
    const next = read();
    journal.record(previous, next, replayDraft);
    previous = next;
  }
  async function replayDraft(value) {
    replaying = true;
    try {
      await restore(value);
      previous = read();
    } finally {
      replaying = false;
    }
  }
  function run(dir) {
    if (blocked()) return;
    capture();
    journal.run(dir).catch((err) => {
      if (fail)
        fail(err);
      else
        console.error(err);
    });
  }
  for (const [dir, button] of Object.entries(buttons))
    button.onclick = () => run(dir);
  sync();
  const onButton = (target) => Object.values(buttons).some((button) => button.contains(target));
  for (const type of ["input", "change", "click", "pointerup", "lostpointercapture", "keyup"]) {
    dialog.addEventListener(type, (e) => {
      if (!onButton(e.target)) queueMicrotask(capture);
    }, opts);
  }
  dialog.addEventListener("keydown", (e) => {
    const dir = historyKey(e);
    if (!dir || typing(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    run(dir);
  }, opts);
  const stop = () => {
    active = false;
    abort.abort();
  };
  if (!signal)
    dialog.addEventListener("close", stop, {once: true});
  else if (signal.aborted)
    stop();
  else
    signal.addEventListener("abort", stop, {once: true});
  return {journal, capture, sync, run};
}
