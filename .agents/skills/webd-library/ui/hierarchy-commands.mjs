import {studioElement as el} from "/kit/studio-ui.mjs";
import {readStored, writeStored} from "/kit/storage.mjs";
import {writeClipboard} from "/kit/feedback.mjs";
import {cssForCopy, mergeCss, classValue, clipboardText} from "./structure.mjs";
import {revertWebdState} from "./states.mjs";
import {appendChildTidy, insertAfter, insertFirst, removeTidy} from "./tidy-dom.mjs";

/** 계층의 복사·붙여넣기, 생성과 순서 변경을 처리한다. @param {object} view @returns {object} */
export function createHierarchyCommands(view) {
  const {
    $,
    ID,
    S,
    CLIP_KEY,
    applyPreviewState,
    modelAt,
    flash,
    mutate,
    pathOf,
    resolvePath,
    renderTree,
    label,
    originTarget
  } = view;

  const selectedModel = () =>
      (S.selected && S.selected !== view.doc?.body && S.selected.isConnected ? modelAt(S.selPath) : null);
  const readClip = () => readStored(CLIP_KEY, null);
  const writeClip = (v) => writeStored(CLIP_KEY, v || null);

  /** 복사(cut이면 잘라내기 표시). 다른 컴포넌트에 붙여도 모양이 같도록 걸린 CSS도 함께 담는다. */
  function copySelected(cut = false) {
    view.previewInput?.clear();
    // 타임라인에서 건 상태(속성·data-webd-*)가 복사본에 섞이지 않게 잠깐 풀고 복사한다
    revertWebdState(S.stateUndo);
    S.stateUndo = [];
    try {
      copySelectedNow(cut);
    } finally {
      applyPreviewState();
    }
  }
  function copySelectedNow(cut) {
    const live = S.selected && S.selected !== view.doc?.body && S.selected.isConnected ? S.selected : null;
    // 구조 편집을 막은 컴포넌트도 복사는 된다(화면에 보이는 요소 그대로). 잘라내기는 구조 편집이 필요하다.
    const m = S.struct.ok ? selectedModel() : live;
    if (!m || !live) {
      flash("복사할 요소를 계층에서 고르세요(body는 복사하지 않아요).");
      return;
    }
    if (cut && !S.struct.ok) {
      flash(S.struct.reason);
      return;
    }
    const ancestors = [];
    for (let n = live.parentElement; n; n = n.parentElement)
      ancestors.push(n);
    // 토큰은 복사한 요소의 클래스(없으면 id, 그것도 없으면 :root) 안에만 담아 붙여넣은 곳의 토큰을 덮어쓰지 않는다
    const scope = live.classList.length ? "." + [...live.classList].map((c) => CSS.escape(c)).join(".") :
        live.id                         ? "#" + CSS.escape(live.id) :
                                          ":root";
    const css = cssForCopy(
        S.styles, (sel) => live.matches(sel) || Boolean(live.querySelector(sel)),
        (sel) => ancestors.some((a) => a.matches(sel)), scope);
    const external = m.cloneNode(true);
    clearCopiedAnchors(external);
    const clip = {
      v: 1,
      from: ID,
      html: external.outerHTML,
      css,
      label: label(m),
      cut: cut ? {path: S.selPath.slice(), html: m.outerHTML} : null
    };
    writeClip(clip);
    // 다른 프로그램에 붙여 넣을 글. 못 써도 편집기 안 복사(writeClip)는 이미 끝났다.
    void writeClipboard(clipboardText(external.outerHTML, css));
    flash(`${cut ? "잘라냄" : "복사함"}: ${clip.label}${css ? " (+CSS)" : ""}`);
    renderTree();
  }

  /** 붙여넣기: 고른 요소 바로 뒤(형제)로, asChild면 그 안 마지막 자식으로. 고른 게 없으면 body 끝. */
  function paste(asChild = false) {
    const clip = readClip();
    if (!clip?.html) {
      flash("붙여넣을 요소가 없어요. 먼저 복사하세요(Ctrl+C).");
      return;
    }
    mutate(clip.cut && clip.from === ID ? "element-move" : "element-paste", () => {
      const tpl = S.model.createElement("template");
      tpl.innerHTML = clip.html;
      let node = tpl.content.firstElementChild;
      if (!node) return false;
      const sel = selectedModel();
      let src = null;
      if (clip.cut && clip.from === ID) {
        src = modelAt(clip.cut.path);
        if (!src || src.outerHTML !== clip.cut.html) src = null;  // 그새 바뀌었으면 복사처럼 붙인다
        if (src && sel && (src === sel && !asChild)) {
          writeClip({...clip, cut: null});
          return false;
        }  // 제자리
        if (src && sel && src.contains(sel)) {
          flash("자기 안으로는 옮길 수 없어요.");
          return false;
        }
      }
      if (clip.from !== ID && clip.css) {
        if (S.styles.length) {
          const k = S.styles.length - 1;
          const r = mergeCss(S.styles[k], clip.css, `${clip.from}에서 붙여넣은 ${clip.label}`);
          if (r.added) {
            S.styles = S.styles.slice();
            S.styles[k] = r.text;
          }
        }
      }
      if (src) node = src.cloneNode(true);
      if (!sel)
        appendChildTidy(S.model.body, node);
      else if (asChild)
        appendChildTidy(sel, node);
      else
        insertAfter(sel, node);
      if (src) {
        removeTidy(src);
        writeClip({...clip, cut: null});
      }
      return {select: node};
    }, {label: clip.label, from: clip.from});
  }

  function duplicateSelected() {
    const m = selectedModel();
    if (!m) {
      flash("복제할 요소를 고르세요.");
      return;
    }
    mutate("element-duplicate", () => {
      const c = m.cloneNode(true);
      clearCopiedAnchors(c);
      insertAfter(m, c);
      return {select: c};
    }, {label: label(m)});
  }
  function editGroup(nodes, deleting) {
    const roots = nodes.filter(node => !nodes.some(other => other !== node && other.contains(node)));
    const models = roots.map(node => modelAt(pathOf(node)));
    if (models.some(node => !node || node === S.model.body)) return;
    const detail = {label: nodes.map(label).join(", ")};
    if (deleting) {
      detail.baseHash = S.hash;
      detail.removedTargets = models.flatMap(
          node => [node, ...node.querySelectorAll("[" + S.originAttr + "]")].map(originTarget).filter(Boolean));
    }
    mutate(deleting ? "element-delete" : "element-duplicate", () => {
      let last = null;
      for (const node of models) {
        if (deleting)
          removeTidy(node);
        else {
          last = node.cloneNode(true);
          clearCopiedAnchors(last);
          insertAfter(node, last);
        }
      }
      return {select: last};
    }, detail);
  }
  function clearCopiedAnchors(root) {
    for (const el of [root, ...root.querySelectorAll("[data-webd-anchor],[" + S.originAttr + "]")]) {
      el.removeAttribute("data-webd-anchor");
      el.removeAttribute(S.originAttr);
    }
  }
  function deleteSelected() {
    const m = selectedModel();
    if (!m) {
      flash("삭제할 요소를 고르세요(body는 지울 수 없어요).");
      return;
    }
    const removedTargets = [m, ...m.querySelectorAll("[" + S.originAttr + "]")].map(originTarget).filter(Boolean);
    mutate("element-delete", () => {
      removeTidy(m);
      return {select: null};
    }, {label: label(m), baseHash: S.hash, removedTargets});
  }
  function moveSibling(first) {
    const m = selectedModel();
    if (!m) return;
    const p = m.parentElement;
    if ((first ? p.firstElementChild : p.lastElementChild) === m) {
      flash(first ? "이미 맨 앞이에요." : "이미 맨 뒤예요.");
      return;
    }
    mutate(first ? "element-first" : "element-last", () => {
      removeTidy(m);
      first ? insertFirst(p, m) : appendChildTidy(p, m);
      return {select: m};
    }, {label: label(m)});
  }
  function wrapInParent() {
    const m = selectedModel();
    if (!m) {
      flash("감쌀 요소를 고르세요.");
      return;
    }
    mutate("element-wrap", () => {
      const wrap = S.model.createElement("div");
      insertAfter(m, wrap);
      removeTidy(m);
      appendChildTidy(wrap, m);
      return {select: wrap};
    }, {label: label(m)});
    if (S.selected) startRename(S.selPath);
  }
  const CREATE = {
    empty: {tag: "div", label: "빈 요소", icon: "state-base"},
    text: {tag: "span", text: "텍스트", label: "텍스트", icon: "text"},
    button: {tag: "button", text: "버튼", attrs: {type: "button"}, label: "버튼", icon: "pick"},
  };
  /** 만들기. parentPath가 없으면 body 끝(최상위), 있으면 그 요소의 마지막 자식. 만든 뒤 바로 이름(클래스) 입력. */
  function createElement(kind, parentPath) {
    const def = CREATE[kind];
    const ok = mutate("element-add", () => {
      const parent = parentPath ? modelAt(parentPath) : S.model.body;
      if (!parent) return false;
      const n = S.model.createElement(def.tag);
      for (const [k, v] of Object.entries(def.attrs || {}))
        n.setAttribute(k, v);
      if (def.text) n.textContent = def.text;
      appendChildTidy(parent, n);
      return {select: n};
    }, {tag: def.tag});
    if (ok && S.selected) startRename(S.selPath);
  }
  function renameAt(path, value) {
    const m = modelAt(path);
    if (!m || m === S.model.body) return;
    const next = classValue(value);
    if ((m.getAttribute("class") || "") === next) return;
    mutate("element-rename", () => {
      next ? m.setAttribute("class", next) : m.removeAttribute("class");
      return {select: m};
    }, {from: m.getAttribute("class") || "", to: next});
  }
  function setTextAt(path, text) {
    const m = modelAt(path);
    if (!m || m.textContent === text) return;
    mutate("element-text", () => {
      m.textContent = text;
      return {select: m};
    }, {label: label(m)});
  }

  /** 계층에서 이름(클래스) 바꾸기 입력. Enter·포커스 해제 = 확정, Esc = 취소 */
  function startRename(path) {
    // 구조를 바꾼 직후면 계층을 다시 그리는 일(MutationObserver)이 먼저 끝난 뒤 입력칸을 띄운다
    if (!S.struct.ok || !path) return;
    setTimeout(() => startRenameNow(path), 0);
  }
  function startRenameNow(path) {
    const key = path.join(".");
    const item = [...$("tree").querySelectorAll(".tree-item")].find((n) => n.dataset.path === key);
    const pick = item?.querySelector(":scope > .tree-row > .tree-pick");
    if (!pick) return;
    const live = resolvePath(path);
    if (!live || live === view.doc.body) return;
    const box = el(
        "span", {class: "tree-rename"}, el("span", {class: "tree-rename-tag", text: live.tagName.toLowerCase() + "."}));
    const inp = el("input", {
      type: "text",
      class: "ui-input",
      value: live.getAttribute("class") || "",
      placeholder: "클래스 이름",
      spellcheck: "false",
      autocomplete: "off",
      "aria-label": "클래스 이름 (공백으로 여러 개)"
    });
    box.append(inp);
    pick.replaceWith(box);
    inp.focus();
    inp.select();
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      if (commit) renameAt(path, inp.value);
      renderTree();
      $("tree").querySelector("[aria-selected=\"true\"] > .tree-row > .tree-pick")?.focus();
    };
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      }
      e.stopPropagation();
    });
    inp.addEventListener("blur", () => finish(true));
  }

  return {
    readClip,
    copySelected,
    paste,
    duplicateSelected,
    editGroup,
    deleteSelected,
    moveSibling,
    wrapInParent,
    CREATE,
    createElement,
    setTextAt,
    startRename
  };
}
