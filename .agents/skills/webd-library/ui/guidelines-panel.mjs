import {extraActions, fillChip} from "/kit/studio-controls.mjs";
import {readStored, writeStored} from "/kit/storage.mjs";
import {versionLabel} from "./review-ui.mjs";

export function createGuidelinesPanel({pane, ui, adapter, assetUrl, go, draftKey, onDirty}) {
  const {node, button, iconButton, field, select, icon, modal} = ui;
  const call = (action, data) => adapter.call("guidelines", action, data);
  let revision, currentText = "", version, snapshot, generation = 0, busy = false;
  let draft = null;
  if (draftKey) {
    draft = readStored(draftKey, null, {
      session: true,
      check: cached => typeof cached?.text === "string" && typeof cached.prior === "string" && cached.base !== undefined
    });
  }
  onDirty?.(!!draft);
  function syncDraft() {
    if (revision !== undefined && !version)
      draft = dirty() ? {text: editor.value, base: revision, prior: currentText} : null;
    if (draftKey) writeStored(draftKey, draft, {session: true});
    onDirty?.(!!draft);
  }

  const head = node("header", "", "guide-head");
  const title = node("h2", "프리셋 지침");
  const scope = node("p");
  const status = node("p", "", "guide-status");
  status.setAttribute("role", "status");
  head.append(title, status, scope);
  const editor = field("textarea", "현재 지침");
  editor.id = "guide-text";
  const content = node("div", "", "guide-content");
  const references = node("section", "", "guide-references");
  const save = iconButton("save", "지침 저장", () => mutate("set", {text: editor.value}), true);
  const reload = iconButton("reset", "다시 읽기", async () => {
    if (dirty() &&
        !await confirm("지침 다시 읽기", "저장하지 않은 지침 편집을 버리고 최신 지침을 읽을까요?", "다시 읽기"))
      return;
    draft = null;
    revision = undefined;
    syncDraft();
    await open();
  });
  const toolbar = node("div", "", "guide-toolbar");
  toolbar.append(reload, save);
  const refHead = node("div", "", "guide-section-head");
  const refTitle = node("h3", "레퍼런스");
  const add = iconButton("plus", "레퍼런스 추가", () => act(addReference));
  refHead.append(refTitle, add);
  const list = node("div", "", "guide-list");
  references.append(refHead, list);
  pane.replaceChildren(head, content, references);
  editor.onkeydown = event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
      if (!save.disabled) save.click();
    }
  };
  editor.oninput = () => {
    if (["", "저장했어요.", "저장 안 됨"].includes(status.textContent)) {
      const next = dirty() ? "저장 안 됨" : "";
      if (status.textContent !== next) status.textContent = next;
    }
    update();
  };

  const normalized = text => text.replace(/\r\n?/g, "\n");
  function dirty() {
    return revision !== undefined && !version && editor.value !== normalized(currentText);
  }
  function update() {
    syncDraft();
    save.disabled = busy || !dirty();
    add.disabled = busy || revision === undefined;
  }
  async function confirm(name, text, accept) {
    return modal({
      name: "guide-confirm",
      title: name,
      content: node("p", text),
      choices: [["cancel", "닫기"], ["ok", accept, true]]
    });
  }
  async function act(fn) {
    if (busy) return;
    busy = true;
    update();
    try {
      await fn();
    } catch (e) {
      status.textContent = e.message;
    } finally {
      busy = false;
      update();
    }
  }
  function mutate(action, data) {
    return act(() => write(action, data));
  }
  async function write(action, data) {
    const seq = generation;
    const before = editor.value;
    const base = revision;
    const pendingText = dirty();
    const result = await call(action, {...data, revision: base});
    if (seq !== generation) {
      await open(version);
      return;
    }
    // 레퍼런스 작업 중이거나 저장 요청 뒤 사용자가 더 입력한 본문은 보존한다.
    const keep = (pendingText && action !== "set") || editor.value !== before;
    revision = result.liveRevision;
    currentText = result.guidelines.text;
    if (!keep) editor.value = currentText;
    renderReferences(result.guidelines.references, false);
    status.textContent = dirty() ? "저장 안 됨" : "저장했어요.";
  }
  function renderReferences(items, readonly) {
    list.replaceChildren();
    refTitle.textContent = items.length ? "레퍼런스 " + items.length : "레퍼런스";
    references.hidden = readonly && !items.length;
    for (const ref of items) {
      const row = node("article", "", "guide-ref");
      if (ref.kind === "photo") {
        const img = node("img");
        img.loading = "lazy";
        img.decoding = "async";
        img.src = assetUrl(ref.asset);
        img.alt = ref.label;
        const enlarge = button(
            "",
            () => act(async () => {
              const full = node("img", "", "guide-full-photo");
              full.src = img.src;
              full.alt = ref.note || ref.label;
              await modal(
                  {name: "guide-photo", title: ref.label, content: full, wide: true, choices: [["cancel", "닫기"]]});
            }));
        enlarge.className = "ui-control guide-thumbnail";
        enlarge.setAttribute("aria-label", ref.label + " 크게 보기");
        enlarge.append(img);
        row.append(enlarge);
      }
      const versionName = ref.kind === "example" && ref.label === ref.sourceVersion;
      const label =
          versionName ? (ref.sourceVersion === "current" ? "현재 저장본" : versionLabel(ref.sourceVersion)) : ref.label;
      const details = node("div", "", "guide-ref-body");
      if (!ref.target) details.append(node("strong", label));
      if (ref.note) details.append(node("p", ref.note));
      const actions = node("div", "", "review-actions");
      if (ref.kind === "example")
        actions.append(iconButton("eye", "예시 보기", () => act(async () => {
                                                        const data = await call("example", {ref: ref.id, version});
                                                        await adapter.preview(data.html, label, null, data.target);
                                                      })));
      if (!readonly) {
        actions.append(
            button("메모 수정", () => act(async () => {
                                  const input = field("textarea", "참고 메모");
                                  input.value = ref.note;
                                  if (await modal({
                                        name: "guide-note",
                                        title: "참고 메모 수정",
                                        content: input,
                                        choices: [["cancel", "닫기"], ["save", "메모 저장", true]]
                                      }))
                                    await write("note", {ref: ref.id, note: input.value});
                                })),
            button("제거", () => act(async () => {
                             if (await confirm("레퍼런스 제거", label + "을 현재 지침에서 제거할까요?", "제거"))
                               await write("remove", {ref: ref.id});
                           })));
      }
      if (ref.kind === "example") {
        const view = actions.firstElementChild;
        if (ref.target) {
          view.className = "ui-control";
          view.removeAttribute("aria-label");
          fillChip(view, [label], null, ref.target.split(":")[0]);
          details.prepend(view);
        } else
          details.append(view);
      }
      if (actions.childElementCount) details.append(extraActions(label, [...actions.children]));
      row.append(details);
      list.append(row);
    }
  }
  async function addReference() {
    const form = node("div", "", "guide-ref-form");
    const type = select("예시 종류", [["photo", "사진"], ["target", "선택한 요소"], ["version", "저장된 버전"]]);
    const file = field("input", "예시 사진");
    file.type = "file";
    file.accept = "image/png,image/jpeg,image/webp,image/gif";
    const versions = await adapter.call("versions", "list");
    const choice = select("저장 버전", [["current", "현재 저장본"], ...versions.files.map(f => [f, versionLabel(f)])]);
    const note = field("textarea", "참고할 점");
    note.placeholder = "예: 종이 질감만 참고하고 색은 현재 팔레트를 유지";
    const noteLabel = node("label", "참고할 점");
    noteLabel.append(note);
    const selectedLabel = adapter.selectionLabel();
    type.querySelector("option[value=\"target\"]").disabled = !selectedLabel;
    const targetLabel = node("p", selectedLabel || "");
    function fields() {
      file.hidden = type.value !== "photo";
      file.disabled = file.hidden;
      file.required = !file.hidden;
      choice.hidden = type.value !== "version";
      targetLabel.hidden = type.value !== "target";
    }
    type.onchange = fields;
    fields();
    form.append(type, file, choice, targetLabel, noteLabel);
    if (!await modal({
          name: "guide-add",
          title: "레퍼런스 추가",
          content: form,
          choices: [["cancel", "닫기"], ["add", "추가", true]]
        }))
      return;
    if (type.value === "photo") {
      const photo = file.files[0];
      if (!photo) throw Error("사진을 선택하세요.");
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(Error("사진을 읽지 못했어요."));
        reader.readAsDataURL(photo);
      });
      await write("photo", {data, label: photo.name, note: note.value});
    } else {
      const selected = type.value === "target" ? await adapter.selectedTarget() : {version: choice.value};
      await write("pin", {...selected, note: note.value});
    }
  }
  async function open(which = null) {
    const seq = ++generation;
    if (dirty()) draft = {text: editor.value, base: revision, prior: currentText};
    version = which;
    revision = undefined;
    update();
    content.replaceChildren();
    references.hidden = true;
    status.textContent = "";
    try {
      const data = await call("show", which ? {version: which} : {});
      if (seq !== generation) return;
      revision = data.liveRevision;
      snapshot = data.revision;
      const doc = data.guidelines;
      content.replaceChildren();
      add.hidden = Boolean(which);
      title.textContent = which ? "저장 당시 지침" : "프리셋 지침";
      scope.textContent = which === "current" ? "현재 HTML 저장 시점" : which ? versionLabel(which) : "";
      scope.hidden = !which;
      if (which) {
        content.append(
            node("p", doc ? doc.text || "저장 당시 지침이 비어 있어요." : "당시 지침 기록 없음", "guide-readonly"));
        const back = iconButton("arrow-left", "현재 지침으로", () => go());
        const restore = iconButton(
            "undo", "당시 지침 복원",
            () => act(async () => {
              if (draft) throw Error("현재 지침의 미저장 편집을 먼저 저장하거나 취소하세요.");
              if (!await confirm(
                      "당시 지침 복원", "문장과 레퍼런스를 현재 지침으로 가져와요. HTML은 유지돼요.", "지침 복원"))
                return;
              await call("restore", {version: which, revision, snapshot});
              await go();
            }));
        restore.disabled = !doc || revision === snapshot;
        const bar = node("div", "", "guide-toolbar");
        bar.append(back, restore);
        content.append(bar);
      } else {
        currentText = doc.text;
        editor.value = currentText;
        if (draft) {
          if (draft.base !== revision)
            status.textContent = "외부에서 지침이 변경됐어요. 작성 중인 문장을 보관한 뒤 최신 지침을 다시 읽으세요.";
          currentText = draft.prior;
          revision = draft.base;
          editor.value = draft.text;
          draft = null;
          if (!status.textContent && dirty()) status.textContent = "저장 안 됨";
        }
        content.append(editor, toolbar);
      }
      references.hidden = !doc;
      renderReferences(doc?.references || [], Boolean(which));
      update();
    } catch (e) {
      if (seq === generation) {
        status.textContent = e.message;
        content.replaceChildren(iconButton("reset", "다시 읽기", () => open(which)));
      }
    }
  }
  return {
    open,
    async saveDraft() {
      if (version || revision === undefined) await go();
      if (dirty()) await mutate("set", {text: editor.value});
      return !draft;
    }
  };
}
