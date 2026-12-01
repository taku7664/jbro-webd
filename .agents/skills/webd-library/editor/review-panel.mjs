import { fillChip, composer as createComposer, extraActions } from "./studio-controls.mjs";
import { addSearchClear, studioIconButton, menuPanel, menuItem, openStudioPopup } from "./studio-ui.mjs";
import { versionLabel } from "./review-ui.mjs";

const STATES = { pending: "미처리", waiting: "확인 대기", closed: "닫힘" };

export function createReviewPanel({ comments, versions, ui, adapter, redraw, message, versionsChanged, openGuidelines, restoreVersion, onWaitingCount }) {
  const { node, named, field, select, button, icon, modal } = ui;
  const { call, selectedTarget, matching, reveal, preview, selectionLabel } = adapter;
  const doc = comments.ownerDocument;
  let active = new Set(), generation = 0, last = new Map(), visible = [], visibleHash, disposed = false;
  const run = fn => async event => {
    const control = event?.currentTarget;
    if (control?.getAttribute("aria-busy") === "true") return;
    control?.setAttribute("aria-busy", "true");
    try { await fn(); } catch (error) { if (!disposed) message(error.message); }
    finally { control?.removeAttribute("aria-busy"); }
  };

  let pinned = null, explicitTarget = false, elementOnly = false;
  const nodesNow = () => adapter.selectionNodes?.() || [];
  function changedTarget(nodes) {
    return pinned && nodes.length && (nodes.length !== pinned.length || nodes.some(node => !pinned.includes(node)));
  }
  const target = named(button("", () => {
    const nodes = nodesNow();
    if (changedTarget(nodes)) { pinned = nodes; selectionChanged(); input.focus(); }
    else { const [first,...rest] = pinned || nodes; if (first?.isConnected) reveal(first,rest); }
  }), "comment-target");
  const input = named(field("textarea", "코멘트 내용"), "comment-text");
  input.placeholder = "코멘트 작성…";

  input.setAttribute("aria-describedby", target.id);
  const add = named(button("", run(async () => {
    const text = input.value.trim(), draft = input.value;
    if (!text) return;
    await call("comments", "add", { ...await selectedTarget(true, pinned), text });
    if (input.value === draft) closeComposer();
    selectionChanged();
    await refresh();
  }), true), "comment-add");
  let selectedFilter = "open", allThreads = [];
  const filters = named(node("div", "", "review-filters"), "comment-filter");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "코멘트 상태");
  const filterButtons = new Map();
  for (const [key, label] of [["open", "열림"], ["closed", "닫힘"], ["all", "전체"], ["waiting", "확인 대기"]]) {
    const count = node("span", "0", "review-count");
    const btn = button("", () => {
      selectedFilter = key;
      renderComments({threads:allThreads, hash:visibleHash});
    });
    btn.classList.add("ui-quiet");
    btn.dataset.filter = key;
    btn.setAttribute("aria-pressed", String(key === selectedFilter));
    btn.append(count, node("span", label));
    filters.append(btn);
    filterButtons.set(key, {btn, count});
  }
  const order = named(select("정렬", [["desc","최근 활동순"],["asc","오래된 활동순"]]), "comment-order");
  const search = named(node("input", "", "ui-input"), "comment-search");
  search.type = "search";
  search.placeholder = "코멘트 검색";
  search.setAttribute("aria-label", "코멘트 검색");
  search.oninput = () => renderComments({threads:allThreads, hash:visibleHash});
  const tools = node("div", "", "review-tools");
  add.setAttribute("aria-label", "코멘트 남기기");
  add.dataset.tip = "코멘트 남기기";
  target.classList.add("review-target");
  const composer = createComposer(input,target,add);
  composer.hidden = true;
  named(composer, "comment-composer");
  const start = named(studioIconButton(icon("plus"), "코멘트 추가", () => openComposer(), {class:"ui-icon-quiet"}), "comment-new");
  start.setAttribute("aria-controls", composer.id);
  start.setAttribute("aria-expanded", "false");
  const cancel = studioIconButton(icon("clear"), "작성 취소", closeComposer, {class:"ui-icon-quiet"});
  const actions = node("div", "", "comment-compose-actions");
  actions.append(cancel, add);
  composer.append(actions);
  function closeComposer() {
    input.value = "";
    pinned = null;
    explicitTarget = false;
    composer.hidden = true;
    start.setAttribute("aria-expanded", "false");
    start.focus();
  }
  async function openComposer(element) {
    const targets = Array.isArray(element) ? element : element ? [element] : null;
    if (targets && input.value.trim() && changedTarget(targets)) {
      if (!await confirmAction("코멘트 대상 변경", "작성 중인 내용을 이 요소에 이어서 작성할까요?", "대상 변경")) {
        input.focus();
        return;
      }
    }
    if (targets) { pinned = targets; explicitTarget = true; }
    composer.hidden = false;
    start.setAttribute("aria-expanded", "true");
    selectionChanged();
    input.focus();
  }
  input.addEventListener("keydown", e => {
    if (e.key === "Escape" && !e.isComposing) { e.preventDefault(); e.stopPropagation(); closeComposer(); }
  });
  const scope = studioIconButton(icon("filter"), "코멘트 필터", () => {
    const menu = menuPanel("코멘트 필터");
    for (const [label, only] of [["전체 요소", false], ["선택한 요소만", true]]) {
      const option = menuItem({label, checked:elementOnly === only, glyph:elementOnly === only ? icon("check") : null});
      option.setAttribute("role","menuitemradio");
      option.onclick = () => {
        elementOnly = only;
        close(true);
        renderComments({threads:allThreads, hash:visibleHash});
      };
      menu.append(option);
    }
    const close = openStudioPopup(menu, {anchor:scope, onClose:() => scope.setAttribute("aria-expanded","false")});
    scope.setAttribute("aria-expanded","true");
  }, { id:"comment-element-filter", class:"ui-icon-quiet", "aria-haspopup":"menu", "aria-expanded":"false" });
  const searchBox = node("div", "", "ui-input-group review-search");
  searchBox.append(search, scope);
  addSearchClear(search, icon("clear"));
  const searchRow = node("div", "", "review-search-row");
  searchRow.append(searchBox, order);
  const filterRow = node("div", "", "review-filter-row");
  filterRow.append(filters, start);
  const picked = new Set();
  let eligible = new Map();
  function checkbox(label) {
    const input = node("input", "", "ui-checkbox");
    input.type = "checkbox";
    input.setAttribute("aria-label", label);
    return input;
  }
  const bulkBar = node("div", "", "review-bulk");
  const allLabel = node("label");
  const selectAll = named(checkbox("전체 선택"), "comment-select-all");
  allLabel.append(selectAll, "전체 선택");
  selectAll.onchange = () => selectComments(selectAll.checked ? eligible.keys() : []);
  const pickedCount = node("output", "0개 선택");
  const closePicked = named(button("일괄 닫기", run(async () => {
    const threads = [...picked].map(id => ({ id, revision: eligible.get(id).revision }));
    if (!threads.length) return;
    try {
      await call("comments", "close-selected", { threads });
      message(threads.length + "개 코멘트를 닫았습니다.");
    } finally { await refresh(); }
  })), "comment-close-selected");
  closePicked.disabled = selectAll.disabled = true;
  bulkBar.append(allLabel, pickedCount, closePicked);
  tools.append(filterRow, searchRow, bulkBar);
  const list = named(node("div"), "comment-list");
  const notice = node("div", "", "review-undo");
  notice.hidden = true;
  const noticeText = node("span", "코멘트 닫힘");
  noticeText.setAttribute("role","status");
  let undoTimer, closedThread;
  const undo = button("실행 취소", run(async () => {
    const thread = closedThread;
    await reopen(thread);
    if (closedThread === thread) notice.hidden = true;
  }));
  notice.append(noticeText, undo);
  comments.replaceChildren(tools, composer, notice, list);
  async function reopen(thread) {
    await call("comments", "reopen", {thread:thread.id, revision:thread.revision});
    await refresh();
  }
  const history = named(node("div"), "version-list");
  const prune = named(button("구버전 정리", run(async () => {
    if (!await confirmAction("구버전 일괄 정리", "현재 버전을 포함해 최신 20개를 보존하고 그 이전 버전을 삭제합니다.", "구버전 정리")) return;
    const { removed } = await call("versions", "prune");
    message(removed.length + "개 삭제");
    await refresh();
  })), "version-prune");
  prune.hidden = prune.disabled = true;
  const versionBar = node("div", "", "review-heading review-history-bar");
  const historyCount = node("strong");
  versionBar.append(historyCount, prune);
  const currentVersion = node("div", "", "review-current");
  versions.replaceChildren(currentVersion, versionBar, history);
  order.onchange = run(refresh);
  input.oninput = selectionChanged;
  function selectionChanged() {
    const label = selectionLabel(true);
    const nodes = adapter.selectionNodes?.() || [];
    if (!input.value.trim() && (!explicitTarget || !nodes.length || changedTarget(nodes))) {
      pinned = null;
      explicitTarget = false;
    }
    else if (!pinned && nodes.length) pinned = nodes;
    const intended = pinned || nodes;
    fillChip(target, intended.length ? intended.map(adapter.elementName) : [label || "요소를 선택하세요"], intended[0]);
    if (changedTarget(nodes)) {
      target.append(icon("target-element"));
      target.dataset.tip = "현재 선택으로 대상 변경 · " + nodes.map(adapter.elementName).join(", ");
    }
    target.disabled = !intended.length;
    add.disabled = !(pinned || label) || !input.value.trim();
    if (active.has("comments") && elementOnly)
      renderComments({threads:allThreads, hash:visibleHash});
    if (changedTarget(nodes)) target.setAttribute("aria-label", target.dataset.tip);
    else target.removeAttribute("aria-label");
  }
  function confirmAction(title, detail, action) {
    return modal({ name: "review-confirm", title, content: node("p", detail), choices: [["cancel","취소"],["confirm",action]] });
  }
  const dateFormat = new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const expandedThreads = new Set();
  function card(t,renderHash) {
    const row = node("article", "", "review-thread");
    row.dataset.state = t.state;
    const details = () => call("comments", "show", { thread: t.id }).then(data => data.thread);
    const hasLiveTarget = !t.deleted && !t.unresolved;
    const locateLabel = hasLiveTarget ? "캔버스에서 찾기" : "작성 당시 보기";
    const targetButton = studioIconButton(icon("target-element"), locateLabel, run(async () => {
      const element = hasLiveTarget && matching(t, visibleHash);
      if (element) reveal(element, (t.additionalTargets || []).map(binding => matching(binding,visibleHash)).filter(Boolean));
      else await preview((await details()).original, "작성 당시", t.originalAnchor || t.anchor, t.originalTarget);
    }), {class:"ui-icon-quiet review-anchor"});
    const head = node("span", "", "review-heading");
    const live = hasLiveTarget && matching(t,renderHash);
    const entries = [t,...(t.additionalTargets || [])];
    const chip = node("span");
    fillChip(chip, t.deleted ? ["삭제된 요소"] : t.unresolved ? ["대상 확인 필요"] : entries.map(item => item.label), live, t.target?.split(":")[0]);
    head.append(chip);
    head.append(node("small", STATES[t.state], t.state === "waiting" ? "review-waiting" : "review-status"));
    const conversation = named(node("div", "", "review-conversation"), "conversation-" + t.id);
    const summary = button("", () => setExpanded(!expandedThreads.has(t.id), true));
    summary.classList.add("review-summary");
    summary.setAttribute("aria-controls", conversation.id);
    const question = node("span", t.text, "review-question");
    const count = node("span", "+" + t.replies.length, "review-reply-count");
    count.dataset.tip = "답글 " + t.replies.length + "개";
    if (!t.replies.length) count.style.visibility = "hidden";
    summary.append(head, question, count, icon("chevron-down"));
    let motion;
    function setExpanded(open, animate = false) {
      if (open) expandedThreads.add(t.id);
      else expandedThreads.delete(t.id);
      const from = conversation.getBoundingClientRect().height;
      motion?.cancel();
      conversation.hidden = false;
      conversation.inert = !open;
      if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const to = open ? conversation.getBoundingClientRect().height : 0;
        motion = conversation.animate([
          {height:from + "px", opacity:open ? 0 : 1},
          {height:to + "px", opacity:open ? 1 : 0}
        ], {duration:170, easing:"ease-out"});
        motion.onfinish = () => { conversation.hidden = !open; };
      } else conversation.hidden = !open;
      summary.setAttribute("aria-expanded", String(open));
      const replies = t.replies.length ? " · 답글 " + t.replies.length + "개" : "";
      summary.setAttribute("aria-label", t.text + replies + " · 대화 " + (open ? "접기" : "펼치기"));
    }
    setExpanded(expandedThreads.has(t.id));
    const stamp = node("time", dateFormat.format(new Date(t.updated)), "review-date");
    stamp.dateTime = t.updated;
    stamp.dataset.tip = new Date(t.updated).toLocaleString();
    function bubble(author, text) {
      const block = node("div", "", "review-message");
      block.dataset.author = author;
      block.append(node("b", author === "ai" ? "AI 답변" : "내 요청"), node("p", text, "review-body"));
      return block;
    }
    const header = node("div", "", "review-card-header");
    const check = checkbox(t.text + " 선택");
    check.disabled = t.state === "closed";
    check.onchange = () => {
      if (check.checked) picked.add(t.id); else picked.delete(t.id);
      syncChecks();
    };
    const checkLabel = node("label", "", "review-pick");
    checkLabel.append(check);
    header.append(checkLabel, summary, targetButton);
    row.append(header, conversation);
    const latestAnswer = t.replies.findLastIndex(reply => reply.author === "ai");
    const latestFirst = t.state === "waiting" && latestAnswer >= 0;
    const history = latestFirst ? node("details", "", "review-earlier") : conversation;
    if (latestFirst) {
      history.append(node("summary", "이전 대화 " + (latestAnswer + 1) + "개"));
      conversation.append(history);
    }
    history.append(bubble("user", t.text));
    for (const [i, reply] of t.replies.entries()) {
      const replyBlock = bubble(reply.author, reply.text);
      (latestFirst && i < latestAnswer ? history : conversation).append(replyBlock);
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
      const secondary = i === latestAnswer ? [toggle] : [...actions.children, toggle];
      actions.append(extraActions("답변", secondary));
      if (latestFirst && i === latestAnswer) replyBlock.insertBefore(actions, replyBlock.querySelector("p"));
      else replyBlock.append(actions);
      replyBlock.append(diff);
    }
    const actions = node("div", "", "review-actions");
    if (t.unresolved || t.deleted) actions.append(button("선택한 요소에 다시 연결", run(async () => {
      await call("comments", "rebind", { ...await selectedTarget(true), thread: t.id });
      await refresh();
    })));
    if (t.state !== "closed") actions.append(button("추가 수정 요청", run(async () => {
      const text = await modal({ name: "review-request", title: "추가 수정 요청", composerTarget: chip.cloneNode(true), input: field("textarea", "추가로 수정할 내용"),
        onSubmit: text => call("comments", "request", { thread: t.id, text }),
        choices: [["cancel","취소"],["request","요청 남기기",true]] });
      if (text) await refresh();
    })), button("코멘트 닫기", run(async () => {
      const result = await call("comments", "close", { thread: t.id, revision:t.revision });
      closedThread = result.thread;
      notice.hidden = false;
      clearTimeout(undoTimer);
      undoTimer = setTimeout(() => { notice.hidden = true; }, 7000);
      await refresh();
    })));
    else actions.append(extraActions("코멘트", [button("다시 열기", run(() => reopen(t)))]));
    const footer = node("footer", "", "review-thread-foot");
    if (t.state !== "closed") actions.lastElementChild.prepend(icon("check"));
    footer.append(stamp, actions);
    conversation.append(footer);
    return row;
  }
  // 폴링 중 바뀌지 않은 카드는 그대로 둬 펼친 diff와 키보드 포커스를 보존한다.
  const cards = new Map();
  function syncChecks() {
    for (const [id, {row}] of cards) {
      row.querySelector(".review-pick input").checked = picked.has(id);
      row.classList.toggle("is-picked", picked.has(id));
    }
    pickedCount.value = picked.size + "개 선택";
    selectAll.checked = eligible.size > 0 && picked.size === eligible.size;
    selectAll.indeterminate = picked.size > 0 && !selectAll.checked;
    selectAll.disabled = !eligible.size;
    closePicked.disabled = !picked.size;
    redraw();
  }
  function selectComments(ids) {
    const next = new Set([...ids].filter(id => eligible.has(id)));
    if (next.size === picked.size && [...next].every(id => picked.has(id))) return;
    picked.clear();
    for (const id of next) picked.add(id);
    syncChecks();
  }
  function renderComments(data) {
    scope.classList.toggle("is-filtered", elementOnly);
    allThreads = data.threads;
    onWaitingCount?.(allThreads.filter(t => t.state === "waiting").length);
    const nodes = nodesNow();
    const targets = elementOnly ? allThreads.filter(t => [t,...(t.additionalTargets || [])].some(binding =>
      nodes.includes(matching(binding,data.hash)))) : allThreads;
    const query = search.value.trim().toLowerCase();
    const scoped = query ? targets.filter(t => [
      t.label, ...(t.additionalTargets || []).map(b => b.label), t.text, ...t.replies.map(r => r.text)
    ].some(value => value?.toLowerCase().includes(query))) : targets;
    const closedCount = scoped.filter(t => t.state === "closed").length;
    const counts = {all:scoped.length, closed:closedCount, open:scoped.length - closedCount,
      waiting:scoped.filter(t => t.state === "waiting").length};
    for (const [key, {btn, count}] of filterButtons) {
      btn.hidden = key === "waiting" && selectedFilter !== "waiting";
      count.textContent = String(counts[key]);
      btn.setAttribute("aria-pressed", String(key === selectedFilter));
    }
    visible = scoped.filter(t => selectedFilter === "all" || (selectedFilter === "open" ? t.state !== "closed" : t.state === selectedFilter));
    visibleHash = data.hash;
    eligible = new Map(visible.filter(t => t.state !== "closed").map(t => [t.id, t]));
    for (const id of picked) if (!eligible.has(id)) picked.delete(id);
    const next = new Map();
    for (const thread of visible) {
      const signature = JSON.stringify(thread);
      const cached = cards.get(thread.id);
      const entry = cached?.signature === signature ? cached : { signature, row: card(thread,data.hash) };
      next.set(thread.id, entry);
    }
    for (const [id, entry] of cards) if (entry !== next.get(id)) entry.row.remove();
    if (!next.size) list.textContent = elementOnly && !nodes.length ? "코멘트를 볼 요소를 선택하세요." : "해당 코멘트가 없습니다.";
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
    syncChecks();
  }
  function renderVersions(data) {
    versionsChanged?.();
    prune.hidden = prune.disabled = data.total <= 20;
    const currentTime = node("strong", data.current.replace("T", " ").slice(0, 19));
    currentVersion.replaceChildren(icon("history"), node("span", "현재 버전"), currentTime);
    if (openGuidelines) currentVersion.append(button("당시 지침", () => openGuidelines("current")));
    historyCount.textContent = data.files.length ? "구버전 " + data.files.length + "개" : "저장된 이전 버전 없음";
    history.replaceChildren();
    for (const version of data.files) {
      const row = node("article", "", "review-version"), actions = node("div", "", "review-actions");
      const display = versionLabel(version);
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
      label.dataset.tip = version;
      const [view,...more] = actions.children;
      row.append(label, view, extraActions(display,more));
      history.append(row);
    }
  }
  async function refresh() {
    const seq = ++generation;
    loading = true;
    try { await Promise.all([...active].map(async key=>{
      const data = await call(key,"list",key==="comments"?{order:order.value}:{});
      if (seq===generation) updateList(key,data);
    })); } finally { if(seq===generation) loading=false; }
  }
  function updateList(key,data) {
    const signature=JSON.stringify(data);
    if (signature===last.get(key)) return;
    last.set(key,signature);
    const container=key==="comments"?list:history;
    const focused=container.contains(doc.activeElement)?doc.activeElement:null;
    const rows=Array.from(container.querySelectorAll("article"));
    const index=focused?rows.indexOf(focused.closest("article")):-1;
    if (key==="comments") renderComments(data); else renderVersions(data);
    if (focused && !focused.isConnected) {
      const current = container.querySelectorAll("article");
      const row = current[Math.min(index, current.length - 1)];
      const replacement = row && [...row.querySelectorAll("button")].find(b => b.textContent === focused.textContent);
      (replacement || row?.querySelector("button") || (key === "comments" ? filterButtons.get(selectedFilter).btn : versions)).focus();
    }
  }
  let loading = false;
  const poll = run(refresh);
  let counting = false;
  async function refreshBadge() {
    if (!onWaitingCount || active.has("comments") || counting || disposed) return;
    counting = true;
    try {
      const { count } = await call("comments", "waiting-count", {});
      if (!disposed && !active.has("comments")) onWaitingCount(count);
    } finally { counting = false; }
  }
  const pollBadge = run(refreshBadge);
  pollBadge();
  const timer = doc.defaultView.setInterval(() => {
    if (!doc.hidden) pollBadge();
    if (!doc.hidden && !loading && active.size) poll();
  }, 1500);
  return {
    show(which) { active = new Set((Array.isArray(which)?which:[which]).filter(key=>key==="comments" || key==="versions")); last.clear(); loading = false; selectionChanged(); run(refresh)(); },
    showWaiting() { search.value = ""; selectedFilter = "waiting"; elementOnly = false; selectionChanged(); renderComments({threads:allThreads,hash:visibleHash}); },
    exitWaiting() { if (selectedFilter === "waiting") { selectedFilter = "open"; renderComments({threads:allThreads,hash:visibleHash}); } },
    selectionChanged, openComposer,
    selectedComments: () => new Set(picked), selectComments,
    markerTargets() {
      return [...eligible.values()].flatMap((thread, index) =>
        [...new Set([thread, ...(thread.additionalTargets || [])].map(binding => matching(binding, visibleHash)).filter(Boolean))]
          .map(element => ({ id:thread.id, number:index + 1, element, selected:picked.has(thread.id) })));
    },
    highlighted() { return active.has("comments") ? [...new Set(visible.flatMap(t => [t, ...(t.additionalTargets || [])].map(binding => matching(binding, visibleHash))).filter(Boolean))] : []; },
    chooseSaveMode() { return modal({ name: "save-choice", title: "변경사항 저장",
      choices: [["cancel","취소"],["overwrite","현재 버전에 덮어쓰기"],["new","새 버전 만들기",true]] }); },
    dispose() { disposed = true; clearTimeout(undoTimer); generation++; doc.defaultView.clearInterval(timer); ui.dismiss(); },
  };
}
