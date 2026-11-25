const STATES = { pending: "미처리", waiting: "확인 대기", closed: "닫힘" };

export function createReviewPanel({ comments, versions, ui, adapter, redraw, message, versionsChanged, openGuidelines, restoreVersion }) {
  const { node, named, field, select, button, icon, modal } = ui;
  const { call, selectedTarget, matching, reveal, preview, selectionLabel } = adapter;
  const doc = comments.ownerDocument;
  let active, generation = 0, last = "", visible = [], visibleHash, disposed = false;
  const run = fn => async event => {
    const control = event?.currentTarget;
    if (control?.getAttribute("aria-busy") === "true") return;
    control?.setAttribute("aria-busy", "true");
    try { await fn(); } catch (error) { if (!disposed) message(error.message); }
    finally { control?.removeAttribute("aria-busy"); }
  };
  const composer = node("div", "", "review-composer");
  const composeHead = node("div", "", "review-heading");
  const target = named(node("span", "", "review-target"), "comment-target");
  const inputLabel = node("label", "새 코멘트");
  const input = named(field("textarea", "코멘트 내용"), "comment-text");
  inputLabel.htmlFor = input.id;
  composeHead.append(inputLabel, target);
  input.placeholder = "수정할 내용을 입력하세요";
  input.setAttribute("aria-describedby", target.id);
  const add = named(button("코멘트 남기기", run(async () => {
    const text = input.value.trim(), draft = input.value;
    if (!text) return;
    await call("comments", "add", { ...await selectedTarget(true), text });
    if (input.value === draft) input.value = "";
    selectionChanged();
    await refresh();
  }), true), "comment-add");
  let selectedFilter = "open", allThreads = [];
  const filters = named(node("div", "", "review-filters"), "comment-filter");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "코멘트 상태");
  const filterButtons = new Map();
  for (const [key, label] of [["open", "열림"], ["closed", "닫힘"], ["all", "전체"]]) {
    const count = node("span", "0", "review-count");
    const btn = button("", () => {
      selectedFilter = key;
      renderComments({threads:allThreads, hash:visibleHash});
    });
    btn.dataset.filter = key;
    btn.setAttribute("aria-pressed", String(key === selectedFilter));
    btn.append(count, node("span", label));
    filters.append(btn);
    filterButtons.set(key, {btn, count});
  }
  const order = named(select("정렬", [["desc","최근 활동순"],["asc","오래된 활동순"]]), "comment-order");
  const tools = node("div", "", "review-tools");
  add.prepend(icon("plus"));
  const composeFoot = node("div", "", "review-compose-foot");
  composeFoot.append(add);
  composer.append(composeHead, input, composeFoot);
  tools.append(filters, order);
  const list = named(node("div"), "comment-list");
  comments.replaceChildren(composer, tools, list);
  const history = named(node("div"), "version-list");
  const prune = named(button("최신 20개 보존하고 정리", run(async () => {
    if (!await confirmAction("구버전 일괄 정리", "현재 버전을 포함해 최신 20개를 보존하고 그 이전 버전을 삭제합니다.", "구버전 정리")) return;
    const { removed } = await call("versions", "prune");
    message(removed.length + "개 삭제");
    await refresh();
  })), "version-prune");
  prune.disabled = true;
  const versionBar = node("div", "", "review-heading review-history-bar");
  const historyCount = node("strong");
  versionBar.append(historyCount, prune);
  const currentVersion = node("div", "", "review-current");
  versions.replaceChildren(currentVersion, versionBar, history);
  order.onchange = run(refresh);
  input.oninput = selectionChanged;
  function selectionChanged() {
    const label = selectionLabel(true);
    target.replaceChildren(icon("pick"), node("span", label || "요소를 선택하세요"));
    target.title = target.textContent;
    add.disabled = !label || !input.value.trim();
  }
  function confirmAction(title, detail, action) {
    return modal({ name: "review-confirm", title, content: node("p", detail), choices: [["cancel","취소"],["confirm",action]] });
  }
  const dateFormat = new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  function card(t) {
    const row = node("article", "", "review-thread");
    row.dataset.state = t.state;
    const details = () => call("comments", "show", { thread: t.id }).then(data => data.thread);
    const targetButton = button(t.deleted ? "삭제된 요소" : t.unresolved ? "대상 확인 필요" : [t, ...(t.additionalTargets || [])].map(item => item.label).join(", "), run(async () => {
      const element = matching(t, visibleHash);
      if (element) reveal(element, (t.additionalTargets || []).map(binding => matching(binding,visibleHash)).filter(Boolean));
      else await preview((await details()).original, "작성 당시", t.originalAnchor || t.anchor, t.originalTarget);
    }));
    const head = node("div", "", "review-heading");
    targetButton.classList.add("review-anchor");
    targetButton.prepend(icon("pick"));
    head.append(targetButton, node("small", STATES[t.state], "review-status"));
    const stamp = node("time", dateFormat.format(new Date(t.updated)), "review-date");
    stamp.dateTime = t.updated;
    stamp.title = new Date(t.updated).toLocaleString();
    function bubble(author, text) {
      const block = node("div", "", "review-message");
      block.dataset.author = author;
      block.append(node("b", author === "ai" ? "AI 답변" : "내 요청"), node("p", text, "review-body"));
      return block;
    }
    row.append(head, bubble("user", t.text));
    for (const [i, reply] of t.replies.entries()) {
      const replyBlock = bubble(reply.author, reply.text);
      row.append(replyBlock);
      if (reply.author !== "ai") continue;
      const actions = node("div", "", "review-actions review-compare");
      if (adapter.compare) {
        const compare = button("변경 전후 비교", run(async () => {
          const revision = (await details()).replies[i];
          await adapter.compare(revision, t);
        }));
        compare.prepend(icon("layout-sheet"));
        actions.append(compare);
      } else {
        for (const [key,title] of [["before","Before"],["after","After"]]) {
          actions.append(button(title, run(async () => preview((await details()).replies[i][key], title,
            reply.anchor || t.originalAnchor || t.anchor, key === "before" ? reply.beforeTarget : null))));
        }
      }
      const diff = named(node("pre"), "diff-" + t.id + "-" + i);
      diff.hidden = true;
      const toggle = button("변경 내역", run(async () => {
        if (diff.hidden && !diff.childNodes.length) {
          const lines = (await details()).replies[i].diff.split("\n");
          const fragment = doc.createDocumentFragment();
          for (const line of lines) {
            const cls = line.startsWith("+ ") ? "diff-add" : line.startsWith("- ") ? "diff-remove" : "";
            fragment.append(node("span", line + "\n", cls));
          }
          diff.append(fragment);
        }
        diff.hidden = !diff.hidden;
        toggle.setAttribute("aria-expanded", String(!diff.hidden));
      }));
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-controls", diff.id);
      toggle.prepend(icon("code"));
      actions.append(toggle);
      replyBlock.append(actions, diff);
    }
    const actions = node("div", "", "review-actions");
    if (t.unresolved || t.deleted) actions.append(button("선택한 요소에 다시 연결", run(async () => {
      await call("comments", "rebind", { ...await selectedTarget(true), thread: t.id });
      await refresh();
    })));
    if (t.state !== "closed") actions.append(button("추가 수정 요청", run(async () => {
      const text = await modal({ name: "review-request", title: "추가 수정 요청", input: field("textarea", "추가로 수정할 내용"),
        choices: [["cancel","취소"],["request","요청 남기기",true]] });
      if (text) { await call("comments", "request", { thread: t.id, text }); await refresh(); }
    })), button("코멘트 닫기", run(async () => {
      await call("comments", "close", { thread: t.id });
      await refresh();
    })));
    const footer = node("footer", "", "review-thread-foot");
    if (t.state !== "closed") actions.lastElementChild.prepend(icon("check"));
    footer.append(stamp, actions);
    row.append(footer);
    return row;
  }
  // 폴링 중 바뀌지 않은 카드는 그대로 둬 펼친 diff와 키보드 포커스를 보존한다.
  const cards = new Map();
  function renderComments(data) {
    allThreads = data.threads;
    const closed = allThreads.filter(t => t.state === "closed").length;
    const counts = {all:allThreads.length, closed, open:allThreads.length - closed};
    for (const [key, {btn, count}] of filterButtons) {
      count.textContent = String(counts[key]);
      btn.setAttribute("aria-pressed", String(key === selectedFilter));
    }
    visible = allThreads.filter(t => selectedFilter === "all" || (t.state === "closed") === (selectedFilter === "closed"));
    visibleHash = data.hash;
    const next = new Map();
    for (const thread of visible) {
      const signature = JSON.stringify(thread);
      const cached = cards.get(thread.id);
      const entry = cached?.signature === signature ? cached : { signature, row: card(thread) };
      next.set(thread.id, entry);
    }
    for (const [id, entry] of cards) if (entry !== next.get(id)) entry.row.remove();
    if (!next.size) list.textContent = "해당 코멘트가 없습니다.";
    else {
      if (!list.childElementCount) list.replaceChildren();
      let at = list.firstElementChild;
      for (const { row } of next.values()) {
        if (row !== at) list.insertBefore(row, at);
        at = row.nextElementSibling;
      }
    }
    cards.clear();
    for (const [id, entry] of next) cards.set(id, entry);
    redraw();
  }
  function renderVersions(data) {
    versionsChanged?.();
    prune.disabled = data.total <= 20;
    const currentTime = node("strong", data.current.replace("T", " ").slice(0, 19));
    currentVersion.replaceChildren(icon("history"), node("span", "현재 버전"), currentTime);
    if (openGuidelines) currentVersion.append(button("당시 지침", () => openGuidelines("current")));
    historyCount.textContent = "구버전 " + data.files.length + "개";
    history.replaceChildren();
    for (const version of data.files) {
      const row = node("article", "", "review-version"), actions = node("div", "", "review-actions");
      const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})([+-]?)(\d{2})(\d{2})(?:-(\d+))?\.html$/.exec(version);
      const display = parts ? parts[1] + " " + parts[2] + ":" + parts[3] + ":" + parts[4] + (parts[8] ? " · " + parts[8] : "") : version;
      actions.append(button("보기", run(async () => {
        const result = await preview((await call("versions", "show", { version })).html, display, null, null, !!restoreVersion);
        if (result === "restore") await restoreVersion({ file:version, at:display });
      })),
        button("삭제", run(async () => {
          if (!await confirmAction("구버전 삭제", display + " 버전을 삭제할까요?", "버전 삭제")) return;
          await call("versions", "delete", { version });
          await refresh();
        })));
      if (openGuidelines) actions.insertBefore(button("당시 지침", () => openGuidelines(version)), actions.lastChild);
      const label = node("time", display);
      label.title = version;
      row.append(label, actions);
      history.append(row);
    }
  }
  async function refresh() {
    const seq = ++generation;
    if (active !== "comments" && active !== "versions") return;
    loading = true;
    let data;
    try { data = await call(active, "list", active === "comments" ? { order: order.value } : {}); }
    finally { if (seq === generation) loading = false; }
    if (seq !== generation) return;
    const signature = JSON.stringify(data);
    if (signature === last) return;
    last = signature;
    const container = active === "comments" ? list : history;
    const focused = container.contains(doc.activeElement) ? doc.activeElement : null;
    const rows = Array.from(container.querySelectorAll("article"));
    const index = focused ? rows.indexOf(focused.closest("article")) : -1;
    if (active === "comments") renderComments(data); else renderVersions(data);
    if (focused && !focused.isConnected) {
      const current = container.querySelectorAll("article");
      const row = current[Math.min(index, current.length - 1)];
      const replacement = row && [...row.querySelectorAll("button")].find(b => b.textContent === focused.textContent);
      (replacement || row?.querySelector("button") || (active === "comments" ? filterButtons.get(selectedFilter).btn : versions)).focus();
    }
  }
  let loading = false;
  const poll = run(refresh);
  const timer = doc.defaultView.setInterval(() => {
    if (!doc.hidden && !loading && (active === "comments" || active === "versions")) poll();
  }, 1500);
  return {
    show(which) { active = which; last = ""; loading = false; selectionChanged(); run(refresh)(); },
    selectionChanged,
    highlighted() { return active === "comments" ? [...new Set(visible.flatMap(t => [t, ...(t.additionalTargets || [])].map(binding => matching(binding, visibleHash))).filter(Boolean))] : []; },
    chooseSaveMode() { return modal({ name: "save-choice", title: "변경사항 저장",
      choices: [["cancel","취소"],["overwrite","현재 버전에 덮어쓰기"],["new","새 버전 만들기",true]] }); },
    dispose() { disposed = true; generation++; doc.defaultView.clearInterval(timer); ui.dismiss(); },
  };
}
