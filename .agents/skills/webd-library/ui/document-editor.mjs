import {formatTime} from "/kit/format.mjs";
import {guardUnload, saveStatus, reportDocumentState} from "/kit/unsaved.mjs";
import {openDialog, toast} from "/kit/feedback.mjs";
import {studioElement as el} from "/kit/studio-ui.mjs";

import {styleBlocks, replaceStyleBlocks} from "./css-model.mjs";
import {markTargets, targets} from "./review-targets.mjs";
import {bodyRange, replaceBody} from "./structure.mjs";
import {componentCss} from "./components.mjs";
import {applyComponentSheet, applyTokenSheet} from "./token-sheet.mjs";

/** 문서 원문, 초안 복구, 저장과 프레임 상태 알림을 묶는다.
 * @param {object} context @returns {object} 편집기 명령
 */
export function createDocumentEditor(context) {
  const {
    $,
    S,
    ID,
    TOKEN,
    journal,
    nowLocal,
    setupViewports,
    pushUndo,
    structureEntry,
    syncLive,
    afterChange,
    pathOf,
    flash,
    commitEditing,
    refreshLibInfo
  } = context;
  let draftTimer = null, firstLoad = true, saving = false, settingsDirty = false, guideDirty = false;
  let draftRequest = Promise.resolve(), reloading = null;
  // 라이브러리 토큰이 문서에 저장된 블록과 다르면 저장할 변경이다(화면 편집과 따로 센다).
  const tokensStale = () => Boolean(S.tokens) && S.tokens.css !== S.tokens.stored;
  // 컴포넌트 블록도 같다: 마스터가 바뀌었거나 인스턴스를 넣고 빼 쓰는 마스터가 달라지면 저장할 변경이다.
  const componentsStale = () => Boolean(S.components?.project) && S.componentCss !== S.components.stored;
  const dirtyNow = () => isDirty() || guideDirty || settingsDirty || tokensStale() || componentsStale();
  const componentMap = () => new Map((S.components?.masters ?? []).map(master => [master.name, master]));
  /** 지금 본문이 쓰는 마스터 CSS를 미리보기에 붙인다. 프로젝트 밖이면 문서에 저장된 블록을 그대로 쓴다. */
  function updateComponentCss() {
    const state = S.components;
    S.componentCss = !state ? "" :
        !state.project      ? state.stored :
                              componentCss(`<body>${S.model?.body?.innerHTML ?? ""}</body>`, componentMap());
    applyComponentSheet($("frame").contentDocument, S.componentCss);
  }
  function setComponents(state) {
    S.components = state ?? null;
    updateComponentCss();
    context.componentsChanged?.();
  }
  async function refreshComponents() {
    const r = await api("/components");
    if (!r.ok) return;
    setComponents(await r.json());
    updateState();
  }
  document.addEventListener("webd-styles-changed", updateComponentCss);
  let tokenNotice = "";
  /** 서버가 준 토큰 상태를 반영하고 미리보기에 붙인다. 문제는 바뀔 때만 알린다. */
  function setTokens(tokens) {
    S.tokens = tokens ?? null;
    applyTokenSheet($("frame").contentDocument, S.tokens?.css);
    let notice = "";
    // 서버는 저장된 파일로 계산하므로, 저장 전에 지운 :root 변수는 빼고 알린다
    const declared = name => S.styles.some(text => new RegExp(`${name.replace(/-/g, "\\-")}\\s*:`).test(text));
    const shadowed = (S.tokens?.shadowed ?? []).filter(declared);
    if (S.tokens?.kept)
      notice = "토큰 파일을 읽지 못해 문서에 저장된 토큰을 그대로 써요. tokens check로 확인하세요.";
    else if (S.tokens?.problems.length)
      notice = `라이브러리 토큰 문제 ${S.tokens.problems.length}개는 빼고 적용했어요.`;
    else if (shadowed.length)
      notice = `문서 CSS가 라이브러리 토큰을 덮어써요: ${shadowed.slice(0, 3).join(", ")}${
          shadowed.length > 3 ? ` 외 ${shadowed.length - 3}개` : ""}`;
    if (notice && notice !== tokenNotice) toast(notice);
    tokenNotice = notice;
  }
  async function refreshTokens() {
    const r = await api("/tokens");
    if (!r.ok) return;
    setTokens(await r.json());
    updateState();
    context.tokensChanged?.();
  }
  const canSave = () => Boolean(S.source && S.editable && !saving && (dirtyNow() || S.file?.temporary));
  function settingsChanged() {
    if (!S.file) return;
    settingsDirty = true;
    updateState();
  }
  guardUnload(() => dirtyNow() || saving);
  function originTarget(el) {
    const marker = el?.getAttribute(S.originAttr);
    const prefix = S.hash + "|";
    return marker?.startsWith(prefix) ? marker.slice(prefix.length) : null;
  }
  function buildModel(html) {
    S.originAttr = "data-webd-origin";
    const lowerHtml = html.toLowerCase();
    while (lowerHtml.includes(S.originAttr))
      S.originAttr += "-x";
    S.model = new DOMParser().parseFromString(markTargets(html, S.originAttr, S.hash + "|"), "text/html");
    S.savedBody = S.model.body.innerHTML;
    S.bodyRange = bodyRange(html);
    if (!S.bodyRange && !/<\/?body\b/i.test(html)) {
      // 생략된 body의 경계를 명시해도 파싱 결과가 동일한 문서만 허용한다.
      const first = originTarget(S.model.body.firstElementChild);
      const token = first && targets(html).find(item => item.target === first);
      if (token) {
        const start = token.offset - token.tag.length - 1;
        const end = /<\/html\s*>\s*$/i.exec(html)?.index ?? html.length;
        const range = {start, end};
        const parse = source => new DOMParser().parseFromString(source, "text/html");
        const original = parse(html);
        const roundTrip = parse(replaceBody(html, original.body.innerHTML, range));
        if (original.documentElement.isEqualNode(roundTrip.documentElement)) S.bodyRange = range;
      }
    }
  }
  const bodyChanged = () => Boolean(S.model) && S.model.body.innerHTML !== S.savedBody;
  /** 저장·내보내기에 쓸 문서: 구조를 바꿨으면 <body> 안쪽을 바꾸고, <style>은 화면의 CSS로 */
  function sourceWithEdits() {
    let base = S.source;
    if (bodyChanged()) {
      const copy = S.model.body.cloneNode(true);
      for (const el of copy.querySelectorAll("[" + S.originAttr + "]"))
        el.removeAttribute(S.originAttr);
      base = replaceBody(base, copy.innerHTML, S.bodyRange);
    }
    return replaceStyleBlocks(base, S.styles);
  }
  // ---------- 서버 ----------

  // 토큰은 주소의 ?t= 또는 서버가 남긴 쿠키(목록에서 넘어온 경우)로 확인한다.
  async function api(path = "", opt = {}) {
    const response = await fetch(`/api/${encodeURIComponent(ID)}${path}`, {
      ...opt,
      headers: {...(TOKEN ? {"x-webd-token": TOKEN} : {}), "content-type": "application/json"},
      cache: "no-store"
    });
    if (response.ok && S.file && opt.method === "POST" && ["/guidelines", "/comments", "/versions"].includes(path)) {
      const {action} = JSON.parse(opt.body);
      if (!["show", "list", "targets", "example", "waiting-count"].includes(action)) settingsChanged();
    }
    return response;
  }

  async function load() {
    const r = await api();
    if (!r.ok) {
      banner(`불러오지 못했어요 (${r.status}). 홈에서 문서를 다시 여세요.`);
      return;
    }
    const d = await r.json();
    S.file = d.document;
    if (S.file?.temporary) {
      $("save").dataset.tip = "새 문서로 저장 · " + S.file.suggested + "\nCtrl+S";
    }

    S.meta = d.meta;
    S.source = d.html;
    S.hash = d.hash;
    S.conflict = false;
    setTokens(d.tokens);
    buildModel(d.html);
    setComponents(d.components);
    S.saved = styleBlocks(d.html);
    S.styles = S.saved.slice();
    journal.clear();
    S.log = [];
    S.editing = null;
    $("name").textContent = d.meta.name;
    $("name").dataset.tip = d.meta.name;
    document.title = `${d.meta.name} · WebD Studio`;
    if (firstLoad) setupViewports(d.meta.viewport);
    hideBanner();
    $("frame").src = `/lib/${encodeURIComponent(ID)}/component.html?h=${d.hash}`;
    updateState();
    const draftBody = typeof d.draft?.body === "string" && d.draft.body !== S.savedBody ? d.draft.body : null;
    if (firstLoad && d.draft && d.draft.baseHash === d.hash && Array.isArray(d.draft.styles) &&
        d.draft.styles.length === S.saved.length &&
        (draftBody != null || d.draft.styles.some((t, i) => t !== S.saved[i]))) {
      const when = formatTime(d.draft.savedAt);
      banner(`저장하지 않은 화면 변경이 남아 있어요${when ? ` (${when})` : ""}.`, [
        [
          "이어서 편집",
          () => {
            pushUndo(structureEntry());
            S.styles = d.draft.styles.slice();
            S.log = d.draft.log || [];
            if (draftBody != null) {
              S.model.body.innerHTML = draftBody;
              syncLive(S.selPath);
            }
            afterChange();
            hideBanner();
          }
        ],
        [
          "버리기",
          () => {
            api("/draft", {method: "POST", body: "null"});
            hideBanner();
          }
        ],
      ]);
    }
    firstLoad = false;
  }

  function savedTargetMap(html) {
    const mapped = new DOMParser().parseFromString(markTargets(html, "data-webd-target-index"), "text/html");
    const targetMap = {};
    for (const edit of S.log) {
      if (edit.kind === "element-delete" && edit.baseHash === S.hash) {
        for (const target of edit.removedTargets ?? [])
          targetMap[target] = null;
      }
    }
    for (const node of [S.model.body, ...S.model.body.querySelectorAll("[" + S.originAttr + "]")]) {
      let dest = mapped.documentElement;
      for (const index of pathOf(node))
        dest = dest?.children[index];
      const origin = originTarget(node);
      if (origin && dest?.localName === node.localName) targetMap[origin] = dest.dataset.webdTargetIndex;
    }
    return targetMap;
  }

  async function saveAs() {
    const input =
        el("input",
           {class: "ui-input", "aria-label": "파일 이름", value: S.file.suggested.replace(/\.jwebd$/i, " 2.jwebd")});
    const name = await openDialog({
      title: "다른 이름으로 저장",
      body: input,
      input,
      size: "sm",
      actions: [{value: "cancel", label: "닫기", dismiss: true}, {value: "ok", label: "저장", primary: true}]
    });
    if (name) await save(false, name);
  }
  async function save(force = false, asName) {
    if (saving || !S.editable || !S.source) return;
    try {
      saving = true;
      document.body.inert = true;
      updateState();
      await saveChanges(force, asName);
    } catch (error) {
      banner("저장하지 못했어요. " + error.message)
    } finally {
      document.body.inert = false;
      saving = false;
      updateState()
    }
  }
  async function saveChanges(force, asName) {
    if (guideDirty && !await context.guides.saveDraft()) {
      flash("지침 탭에서 저장 상태를 확인하세요.");
      return;
    }
    if (S.editing) commitEditing();
    if (!dirtyNow() && !force && !S.file?.temporary && !asName) return;
    const mode = S.file?.temporary || asName || !isDirty() ? "new" : await context.review.chooseSaveMode();
    if (!mode) return;
    let html;
    try {
      html = sourceWithEdits();
    } catch (e) {
      banner(e.message);
      return;
    }
    clearTimeout(draftTimer);
    await draftRequest;
    await context.flush();

    const targetMap = bodyChanged() ? savedTargetMap(html) : undefined;
    const r = await api(
        "/save", {method: "POST", body: JSON.stringify({html, baseHash: S.hash, force, mode, targetMap, asName})});
    const d = await r.json().catch(() => ({}));
    if (r.status === 409 && S.file) {
      banner(
          d.error || "문서가 변경됐어요.",
          [["다른 이름으로 저장", saveAs], ["파일 다시 불러오기 (화면 변경 버림)", () => reloadFile()]]);
      return;
    }
    if (r.status === 409) {
      S.conflict = true;
      updateState();
      banner("편집을 시작한 뒤 파일이 바뀌어 저장하지 않았어요(다른 작업이나 창에서 저장한 것 같아요).", [
        ["내 화면 내용으로 덮어쓰기", () => save(true)],
        ["파일 다시 불러오기 (화면 변경 버림)", () => discardAndReload()],
      ]);
      return;
    }
    if (!r.ok) {
      banner(`저장하지 못했어요: ${d.error || r.status}`);
      updateState();
      return;
    }
    settingsDirty = false;
    S.source = d.html;
    S.hash = d.hash;
    S.meta = d.meta;
    setTokens(d.tokens);
    if (d.created) {
      S.file.temporary = false;
      S.file.path = d.created;
      S.file.suggested = d.created.split(/[\\/]/).at(-1);
      $("save").dataset.tip = "저장 · " + d.created + "\nCtrl+S";
      if (window.parent !== window)
        window.parent.postMessage(
            {type: "jbro-studio:file-created", path: d.created, replace: true},
            document.referrer ? new URL(document.referrer).origin : "*");
    }
    S.conflict = false;
    S.saved = styleBlocks(d.html);
    S.log = [];
    // 저장한 원문으로 모델을 다시 만들되, 미리보기와 같은 구조인지 확인해 둔다(경로가 그대로 맞아야 한다)
    buildModel(d.html);
    setComponents(d.components);
    hideBanner();
    updateState(`저장됨 · ${formatTime(d.meta.updatedAt)}`);
    if (d.warnings?.length) toast(d.warnings.join(" "));
    refreshLibInfo();
  }

  /** 화면 변경을 버리고 파일을 다시 읽는다. 남은 초안도 지운다. */
  async function discardAndReload() {
    clearTimeout(draftTimer);
    await api("/draft", {method: "POST", body: "null"}).catch(() => {});
    await load();
  }

  /** 작업 사본을 버리고 .jwebd를 다시 읽는다. 읽는 동안 한 편집은 덮이므로 그동안 화면을 잠근다. */
  function reloadFile() {
    return reloading ??= withInputLocked(readFile)
                             .catch(error => banner("파일을 다시 불러오지 못했어요: " + error.message))
                             .finally(() => { reloading = null; });
  }

  async function withInputLocked(work) {
    const focused = document.activeElement;
    // inert는 포커스가 없을 때 문서에 걸린 단축키(Delete 등)를 막지 않는다
    const swallow = event => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", swallow, true);
    focused?.blur();
    document.body.inert = true;
    try {
      await work();
    } finally {
      document.body.inert = false;
      window.removeEventListener("keydown", swallow, true);
      if (focused?.isConnected) focused.focus({preventScroll: true});
    }
  }

  async function readFile() {
    clearTimeout(draftTimer);
    await draftRequest;
    const response = await api("/reload", {method: "POST", body: "null"});
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? response.status);
    settingsDirty = false;
    await load();
    setState("파일이 바뀌어 다시 불러옴");
  }

  function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      const body = isDirty() ? {
        baseHash: S.hash,
        baseUpdatedAt: S.meta.updatedAt,
        savedAt: nowLocal(),
        styles: S.styles,
        log: S.log,
        ...(bodyChanged() ? {body: S.model.body.innerHTML} : {})
      } :
                               null;
      draftRequest = draftRequest
                         .then(async () => {
                           const result = await api("/draft", {method: "POST", body: JSON.stringify(body)});
                           if (!result.ok && result.status !== 409) throw new Error("초안을 남기지 못했어요.");
                         })
                         .catch(error => banner(error.message));
    }, 800);
  }

  function listen() {
    const es =
        new EventSource(`/api/${encodeURIComponent(ID)}/events${TOKEN ? `?t=${encodeURIComponent(TOKEN)}` : ""}`);
    es.onmessage = async (ev) => {
      let d;
      try {
        d = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (d.comments || d.agent) {
        // 코멘트가 바뀌었거나 AI가 답하는 중: 코멘트 창과 패널이 받는다(editor-app.mjs)
        dispatchEvent(new CustomEvent("webd:comments", {detail: d}));
        return;
      }
      if (d.tokens) {
        refreshTokens();
        return;
      }
      if (d.components) {
        refreshComponents();
        return;
      }
      if (d.outside) {
        await reloading;
        // 토큰만 바뀐 상태는 다시 불러와도 잃을 편집이 없다(토큰 이름 바꾸기가 이 문서를 고친 경우).
        if (!isDirty() && !guideDirty && !settingsDirty && !saving) {
          reloadFile();
          return;
        }
        banner("파일이 밖에서 바뀌었어요(다른 작업이나 창에서 저장). 화면에 저장하지 않은 변경이 있어요.", [
          ["파일 다시 불러오기 (화면 변경 버림)", () => reloadFile()],
          ["다른 이름으로 저장", saveAs],
        ]);
        return;
      }
      if (saving || !d.hash || d.hash === S.hash) return;
      if (!isDirty()) {
        load().then(() => setState("파일이 바뀌어 다시 불러옴"));
        return;
      }
      S.conflict = true;
      updateState();
      banner("파일이 밖에서 바뀌었어요(다른 작업이나 창에서 저장). 화면에 저장하지 않은 변경이 있어요.", [
        ["파일 다시 불러오기 (화면 변경 버림)", () => discardAndReload()],
        ["화면 변경 유지", () => hideBanner()],
      ]);
    };
  }

  // ---------- 상태 ----------

  const isDirty = () =>
      S.styles.length !== S.saved.length || S.styles.some((t, i) => t !== S.saved[i]) || bodyChanged();
  const saveState = saveStatus($("state"));
  /** 저장 상태 자리에 잠깐 다른 글을 보인다(저장 안 됨 표시는 그대로) */
  function setState(text) {
    saveState.update({dirty: isDirty() || guideDirty, text});
  }
  function updateState(text) {
    const dirty = dirtyNow();
    reportDocumentState({dirty, saving});
    let note = text;
    if (guideDirty)
      note = isDirty() ? "화면 · 지침 저장 안 됨" : "지침 저장 안 됨";
    else if (tokensStale() && !isDirty() && !settingsDirty)
      note = "토큰 바뀜 · 저장하면 반영";
    if (S.file?.temporary && !dirty && !saving) note = "저장하면 " + S.file.suggested + " 생성";
    saveState.update({dirty, saving, count: S.log.length, text: note});
    $("save").disabled = !canSave();
    $("undo").disabled = !journal.can("undo");
    $("redo").disabled = !journal.can("redo");
  }
  function banner(text, actions = []) {
    const b = $("banner");
    b.replaceChildren(document.createTextNode(text));
    for (const [label, fn] of actions) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ui-control";
      btn.textContent = label;
      btn.onclick = fn;
      b.append(btn);
    }
    b.hidden = false;
  }
  function hideBanner() {
    $("banner").hidden = true;
  }

  return {
    api,
    save,
    saveAs,
    canSave,
    load,
    listen,
    updateState,
    banner,
    hideBanner,
    bodyChanged,
    originTarget,
    sourceWithEdits,
    discardAndReload,
    isDirty,
    setState,
    scheduleDraft,
    settingsChanged,
    setComponents,
    refreshComponents,
    refreshTokens,
    componentMap,
    setGuideDirty(value) {
      guideDirty = value;
      updateState()
    }
  };
}
