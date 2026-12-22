// comment-popup.mjs — 캔버스 요소 옆에 뜨는 코멘트 창(구글 독스처럼). 새 코멘트를 쓰거나 스레드 하나를 보고 답한다.
// 오른쪽 코멘트 패널(review-panel.mjs)과 같은 스레드를 같은 API(comments)로 다룬다. AI가 답하는 중이면 창에 표시한다.
import {fillChip} from "/kit/studio-controls.mjs";
import {studioIconButton} from "/kit/studio-ui.mjs";
import {timeElement} from "/kit/format.mjs";

const STATES = {pending: "미처리", waiting: "확인 대기", closed: "닫힘"};
const GAP = 12;

/**
 * @param {object} options
 * @param {object} options.adapter html-review.mjs(call·selectedTarget·matching·documentNode·compare)
 * @param {object} options.ui review-ui.mjs 컨트롤
 * @param {() => {frame: HTMLIFrameElement, stage: HTMLElement}} options.host 캔버스 iframe과 그 둘레
 * @param {(text: string) => void} options.message 오류 알림
 * @param {() => void} options.changed 스레드가 바뀌면(패널·마커 다시 그리기)
 */
export function createCommentPopup({adapter, ui, host, message, changed}) {
  const {node, icon} = ui;
  const box = node("section", "", "comment-popup");
  box.hidden = true;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "코멘트");
  document.body.append(box);
  const working = new Set();  // AI가 답하는 중인 스레드
  let mode = null;  // {kind: "compose", targets, documentScope} | {kind: "thread", id, thread}
  let anchors = [], seq = 0;

  const field = (label, placeholder) => {
    const input = node("textarea", "", "ui-input comment-popup-input");
    input.rows = 2;
    input.placeholder = placeholder;
    input.setAttribute("aria-label", label);
    return input;
  };
  const iconButton = (name, label, action, primary = false) =>
      studioIconButton(icon(name), label, action, {class: "ui-icon-compact" + (primary ? " ui-primary" : " ui-icon-quiet")});
  function busy(fn) {
    return async event => {
      const control = event?.currentTarget;
      if (control?.getAttribute("aria-busy") === "true") return;
      control?.setAttribute("aria-busy", "true");
      try {
        await fn();
      } catch (error) {
        message(error.message);
      } finally {
        control?.removeAttribute("aria-busy");
      }
    };
  }
  /** 보내기: Ctrl/Cmd+Enter, 닫기: Esc */
  function keys(input, send) {
    input.addEventListener("keydown", event => {
      if (event.isComposing) return;
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        send.click();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    });
  }
  function chip(labels, tag) {
    const el = node("span", "", "comment-popup-target");
    if (!labels) {
      fillChip(el, ["문서 전체"]);
      el.firstElementChild.replaceWith(icon("file"));
    } else
      fillChip(el, labels, null, tag);
    return el;
  }
  function bubble(reply) {
    const block = node("div", "", "review-message");
    block.dataset.author = reply.author;
    const head = node("div", "", "comment-popup-who");
    head.append(node("b", reply.author === "ai" ? "AI" : "나"));
    if (reply.at) head.append(timeElement(reply.at, {className: "review-date"}));
    block.append(head, node("p", reply.text, "review-body"));
    return block;
  }

  function renderCompose() {
    const {targets, documentScope} = mode;
    const top = node("header", "", "comment-popup-head");
    top.append(chip(documentScope ? null : targets.map(adapter.elementName), targets[0]?.localName),
        iconButton("clear", "닫기", close));
    const input = field("코멘트 내용", "코멘트 작성…");
    const send = iconButton("send", "코멘트 남기기 (Ctrl+Enter)", busy(async () => {
      const text = input.value.trim();
      if (!text) return input.focus();
      // 대상은 보낼 때의 것(빈 창은 선택을 따라 바뀐다)
      const where = mode.documentScope ? {scope: "document"} : await adapter.selectedTarget(true, mode.targets);
      const {thread} = await adapter.call("comments", "add", {...where, text});
      changed();
      openThread(thread.id, thread);
    }), true);
    keys(input, send);
    const foot = node("div", "", "comment-popup-compose");
    foot.append(input, send);
    box.replaceChildren(top, foot);
  }

  function renderThread() {
    const t = mode.thread;
    const focused = box.contains(document.activeElement) && document.activeElement.tagName === "TEXTAREA";
    const draft = box.querySelector("textarea")?.value ?? "";
    const top = node("header", "", "comment-popup-head");
    const state = node("small", STATES[t.state], "comment-popup-state");
    state.dataset.state = t.state;
    const tools = node("div", "", "comment-popup-tools");
    if (t.state === "closed")
      tools.append(iconButton("reset", "다시 열기", busy(async () => {
        await adapter.call("comments", "reopen", {thread: t.id, revision: t.revision});
        await refresh();
        changed();
      })));
    else
      tools.append(iconButton("check", "코멘트 닫기", busy(async () => {
        await adapter.call("comments", "close", {thread: t.id, revision: t.revision});
        changed();
        close();
      })));
    tools.append(iconButton("clear", "창 닫기", close));
    top.append(chip(t.scope === "document" ? null : [t.label, ...(t.additionalTargets || []).map(item => item.label)],
                    t.target?.split(":")[0]),
               state, tools);
    const list = node("div", "", "comment-popup-messages");
    list.append(bubble({author: "user", text: t.text, at: t.created}));
    for (const reply of t.replies)
      list.append(bubble(reply));
    if (working.has(t.id) && t.state !== "closed") {
      const typing = node("div", "", "comment-popup-working");
      typing.setAttribute("role", "status");
      typing.append(node("span", "", "comment-popup-dots"), node("span", "AI가 답하는 중"));
      list.append(typing);
    }
    box.replaceChildren(top, list);
    if (t.state !== "closed") {
      const input = field("답글", "답글 또는 추가 요청…");
      input.value = draft;
      const send = iconButton("send", "보내기 (Ctrl+Enter)", busy(async () => {
        const text = input.value.trim();
        if (!text) return input.focus();
        await adapter.call("comments", "request", {thread: t.id, text});
        input.value = "";
        await refresh();
        changed();
      }), true);
      keys(input, send);
      const foot = node("div", "", "comment-popup-compose");
      foot.append(input, send);
      box.append(foot);
      if (focused) input.focus();
    }
    list.scrollTop = list.scrollHeight;
  }

  async function refresh() {
    if (mode?.kind !== "thread") return;
    const id = mode.id, mine = ++seq;
    const {threads, hash} = await adapter.call("comments", "list", {});
    if (mine !== seq || mode?.id !== id) return;
    const thread = threads.find(item => item.id === id);
    if (!thread) return close();
    const same = JSON.stringify(thread) === JSON.stringify(mode.thread) && mode.working === working.has(id);
    mode.thread = thread;
    mode.hash = hash;
    mode.working = working.has(id);
    anchors = threadAnchors(thread, hash);
    if (!same) renderThread();
    position();
  }
  function threadAnchors(thread, hash) {
    if (thread.scope === "document") return [];
    return [thread, ...(thread.additionalTargets || [])].map(binding => adapter.matching(binding, hash)).filter(Boolean);
  }

  /** 요소 오른쪽(자리가 없으면 왼쪽)에 붙인다. 요소가 없으면 캔버스 왼쪽 위 */
  function position() {
    if (box.hidden) return;
    const {frame, stage} = host();
    const frameRect = frame.getBoundingClientRect(), stageRect = stage.getBoundingClientRect();
    const scale = frame.clientWidth ? frameRect.width / frame.clientWidth : 1;
    const live = anchors.filter(el => el.isConnected);
    let rect = {left: frameRect.left, top: frameRect.top, right: frameRect.left, bottom: frameRect.top};
    if (live.length) {
      const rects = live.map(el => el.getBoundingClientRect());
      rect = {
        left: frameRect.left + Math.min(...rects.map(r => r.left)) * scale,
        top: frameRect.top + Math.min(...rects.map(r => r.top)) * scale,
        right: frameRect.left + Math.max(...rects.map(r => r.right)) * scale,
        bottom: frameRect.top + Math.max(...rects.map(r => r.bottom)) * scale
      };
    }
    const width = box.offsetWidth, height = box.offsetHeight;
    let left = rect.right + GAP;
    if (left + width > stageRect.right - GAP) left = rect.left - GAP - width;
    left = Math.max(stageRect.left + GAP, Math.min(left, stageRect.right - GAP - width));
    const top = Math.max(stageRect.top + GAP, Math.min(rect.top, stageRect.bottom - GAP - height));
    box.style.left = Math.round(left) + "px";
    box.style.top = Math.round(top) + "px";
  }

  function show() {
    box.hidden = false;
    position();
  }
  function openThread(id, thread = null) {
    if (mode?.kind !== "thread" || mode.id !== id) box.replaceChildren();  // 다른 창에서 쓰던 글을 답글 칸에 옮기지 않는다
    mode = {kind: "thread", id, thread: thread ?? {id, text: "", replies: [], state: "pending"}};
    box.dataset.mode = "thread";
    anchors = thread ? threadAnchors(thread, null) : [];
    if (thread) renderThread();
    show();
    refresh().catch(error => message(error.message));
  }
  function close() {
    mode = null;
    anchors = [];
    box.hidden = true;
    box.replaceChildren();
  }

  // 창이 열린 동안 스레드를 다시 읽는다(편집기 SSE가 놓친 변경 대비)
  const timer = setInterval(() => {
    if (mode?.kind === "thread" && !document.hidden) refresh().catch(() => {});
  }, 3000);

  return {
    /** 고른 요소(없으면 문서 전체)에 새 코멘트를 쓴다 */
    compose(targets) {
      const list = (targets || []).filter(Boolean);
      mode = {kind: "compose", targets: list, documentScope: !list.length};
      box.dataset.mode = "compose";
      anchors = list;
      renderCompose();
      show();
      box.querySelector("textarea").focus();  // 보이게 한 뒤에야 포커스가 들어간다
    },
    openThread,
    close,
    /** 선택이 바뀌었다: 아직 아무것도 쓰지 않은 새 코멘트는 대상을 지금 선택으로 바꾼다 */
    selectionChanged() {
      if (mode?.kind !== "compose" || mode.documentScope || box.querySelector("textarea")?.value.trim()) return;
      const nodes = adapter.selectionNodes?.() || [];
      if (!nodes.length || (nodes.length === mode.targets.length && nodes.every((n, i) => n === mode.targets[i]))) return;
      mode.targets = nodes;
      anchors = nodes;
      box.querySelector(".comment-popup-target").replaceWith(chip(nodes.map(adapter.elementName), nodes[0].localName));
      position();
    },
    /** 캔버스 다른 곳을 눌렀을 때: 쓰던 글이 없으면 닫는다 */
    dismissIfIdle() {
      if (!mode || box.querySelector("textarea")?.value.trim()) return;
      close();
    },
    get openId() {
      return mode?.kind === "thread" ? mode.id : null;
    },
    position,
    /** 편집기 서버가 알린 사건: {comments: true} 또는 {agent: {thread, working} | {working: [...]}} */
    live(event) {
      if (event.agent) {
        if (Array.isArray(event.agent.working)) {
          working.clear();
          for (const id of event.agent.working)
            working.add(id);
        } else if (event.agent.thread) {
          if (event.agent.working)
            working.add(event.agent.thread);
          else
            working.delete(event.agent.thread);
        }
      }
      if (mode?.kind === "thread") refresh().catch(() => {});
    },
    dispose() {
      clearInterval(timer);
      box.remove();
    }
  };
}
