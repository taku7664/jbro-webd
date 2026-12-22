// component-panel.mjs — 삽입 탭. 프로젝트 마스터와 섹션 블록을 미리보기 카드로 보이고, 누르면 고른 요소 뒤에,
// 캔버스로 끌면 놓은 자리에 넣는다. 마스터와 달라진 인스턴스 맞추기, 고른 요소로 마스터 만들기, 마스터 문서의
// 변형 축·슬롯도 여기서 한다(고른 인스턴스의 변형·되돌리기·해제는 스타일 탭 머리 줄). 계산은 CLI와 같은
// ui/components.mjs를 쓰고, 문서를 바꾸는 일은 모두 mutate(되돌리기 한 칸)로 한다.
import {openDialog, toast} from "/kit/feedback.mjs";
import {field, searchField} from "/kit/form-fields.mjs";
import {icon} from "/kit/icons.mjs";
import {emptyState, studioElement as el, studioIconButton} from "/kit/studio-ui.mjs";
import {
  INSTANCE_ATTR,
  MASTER_ATTR,
  SLOT_ATTR,
  VARIANTS_ATTR,
  componentCss,
  formatVariants,
  instanceHtml,
  parseVariants,
  syncInstances,
  validName
} from "./components.mjs";
import {INSERT_DRAG_END, insertDragActive, startInsertDrag} from "./insert-drag.mjs";
import {previewDoc, previewThumb} from "./insert-preview.mjs";
import {cssForCopy} from "./structure.mjs";
import {appendChildTidy, insertAfter} from "./tidy-dom.mjs";
import {BLOCKS, mergeBlockCss} from "./section-blocks.mjs";

/**
 * @param {object} view pane, S, api, mutate, modelAt, flash, masters()(이름 → 마스터 Map), setComponents, openFile,
 *   openMatrix, frame(캔버스 iframe), toModel(미리보기 요소 → 모델 요소)
 * @returns {{render: () => void}}
 */
export function createComponentPanel(view) {
  const {pane, S, api, mutate, modelAt, flash} = view;
  let query = "";
  const search = searchField("컴포넌트·블록 찾기");
  search.input.addEventListener("input", () => {
    query = search.input.value.trim().toLowerCase();
    render();
  });
  const body = el("div", {class: "cp-body"});
  pane.replaceChildren(el("div", {class: "cp-search"}, search.root), body);
  const matches = name => !query || name.toLowerCase().includes(query);

  const selectedModel = () => (S.selected?.isConnected && S.selPath ? modelAt(S.selPath) : null);
  const clean = node => {
    const copy = node.cloneNode(true);
    for (const item of [copy, ...copy.querySelectorAll("[" + S.originAttr + "]")])
      item.removeAttribute(S.originAttr);
    return copy;
  };
  const outermost = () => [...S.model.body.querySelectorAll(`[${INSTANCE_ATTR}]`)].filter(
      node => !node.parentElement.closest(`[${INSTANCE_ATTR}]`));
  const masterRoot = () => {
    const first = S.model?.body?.firstElementChild;
    return first?.hasAttribute(MASTER_ATTR) ? first : null;
  };
  /** 인스턴스 하나를 마스터에 맞춘 원문. 같으면 null. */
  const synced = (node, masters) => {
    const result = syncInstances(`<body>${clean(node).outerHTML}</body>`, masters);
    return result.updated.length ? result.html.slice(6, -7) : null;
  };

  function outdated(masters) {
    const names = new Set(), missing = new Set();
    for (const node of outermost()) {
      const name = node.getAttribute(INSTANCE_ATTR);
      if (!masters.has(name))
        missing.add(name);
      else if (synced(node, masters) !== null)
        names.add(name);
    }
    return {names: [...names], missing: [...missing]};
  }

  function syncAll() {
    const masters = view.masters();
    mutate("component-sync", () => {
      let count = 0;
      for (const node of outermost()) {
        if (!masters.has(node.getAttribute(INSTANCE_ATTR))) continue;
        const next = synced(node, masters);
        if (next === null) continue;
        const tpl = S.model.createElement("template");
        tpl.innerHTML = next;
        node.replaceWith(tpl.content.firstElementChild);
        count++;
      }
      return count ? {select: null} : false;
    }) && flash("인스턴스를 마스터에 맞췄어요.");
  }

  /** 놓을 자리(미리보기 기준)를 모델 기준으로. 없으면 고른 요소 뒤(블록은 그 요소가 든 본문 바로 아래 요소 뒤). */
  function placeAt(drop, block) {
    if (drop) return {node: drop.node ? view.toModel(drop.node) : null, where: drop.where};
    const sel = selectedModel();
    if (!sel || sel === S.model.body) return {node: null, where: "end"};
    return {node: block ? sel.closest("body > *") ?? sel : sel, where: "after"};
  }
  function put(node, at) {
    if (at.node && at.where === "before")
      at.node.before(node);
    else if (at.node)
      insertAfter(at.node, node);
    else
      appendChildTidy(S.model.body, node);
  }

  function insert(master, drop) {
    mutate("component-insert", () => {
      const tpl = S.model.createElement("template");
      tpl.innerHTML = instanceHtml(master);
      const node = tpl.content.firstElementChild;
      put(node, placeAt(drop, false));
      return {select: node};
    }, {label: master.name});
  }

  /** 모델 요소의 속성 하나를 바꾼다(null이면 지운다). 되돌리기 한 칸. */
  function setAttr(node, name, value, kind) {
    mutate(kind, () => {
      if (!node.isConnected || node.getAttribute(name) === value) return false;
      if (value === null)
        node.removeAttribute(name);
      else
        node.setAttribute(name, value);
      return {select: node};
    });
  }

  async function createMaster() {
    const node = selectedModel(), live = S.selected;
    if (!node || node === S.model.body) return flash("마스터로 만들 요소를 먼저 고르세요.");
    if (node.closest(`[${INSTANCE_ATTR}]`)) return flash("인스턴스 안 요소는 마스터로 만들 수 없어요.");
    const name = el("input", {
      class: "ui-input",
      "aria-label": "컴포넌트 이름",
      placeholder: "button",
      spellcheck: "false",
      value: (node.classList[0] ?? node.tagName.toLowerCase()).toLowerCase().replace(/[^a-z0-9-]/g, "-")
    });
    await openDialog({
      title: "컴포넌트 만들기",
      input: name,
      body: [field("이름", name)],
      actions: [{value: "close", label: "닫기", dismiss: true}, {value: "create", label: "만들기", primary: true}],
      async onSubmit(value) {
        if (!validName(value)) throw new Error("영문 소문자·숫자·하이픈으로, 글자로 시작하세요.");
        const ancestors = [];
        for (let n = live.parentElement; n; n = n.parentElement)
          ancestors.push(n);
        const scope = live.classList.length ? "." + [...live.classList].map(c => CSS.escape(c)).join(".") : ":root";
        const css = cssForCopy(
            S.styles, sel => live.matches(sel) || Boolean(live.querySelector(sel)),
            sel => ancestors.some(a => a.matches(sel)), scope);
        const root = clean(node);
        root.setAttribute(MASTER_ATTR, value);
        const html = `<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<title>${value}</title>\n` +
            `<style>\n${css}\n</style>\n</head>\n<body>\n${root.outerHTML}\n</body>\n</html>\n`;
        const r = await api("/components-create", {method: "POST", body: JSON.stringify({name: value, html})});
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || `만들지 못했어요(${r.status})`);
        view.setComponents(data.components);
        setAttr(node, INSTANCE_ATTR, value, "component-create");
        toast(`${value} 컴포넌트를 만들었어요.`, {action: {label: "열기", run: () => view.openFile(data.path)}});
      }
    });
  }

  /** 섹션 블록을 놓은 자리(없으면 고른 요소 뒤, 그것도 없으면 본문 끝)에 넣고 없는 CSS만 마지막 <style>에 더한다. */
  function insertBlock(block, drop) {
    if (!S.styles.length) return flash("문서에 <style>이 없어 블록 CSS를 넣을 수 없어요.");
    mutate("block-insert", () => {
      const tpl = S.model.createElement("template");
      tpl.innerHTML = block.html;
      const node = tpl.content.firstElementChild;
      put(node, placeAt(drop, true));
      const k = S.styles.length - 1, merged = mergeBlockCss(S.styles[k], block);
      if (merged.added) {
        S.styles = S.styles.slice();
        S.styles[k] = merged.text;
      }
      return {select: node};
    }, {label: block.name});
  }

  async function markSlot(node) {
    if (node.hasAttribute(SLOT_ATTR)) return setAttr(node, SLOT_ATTR, null, "component-slot");
    const name = el("input", {class: "ui-input", "aria-label": "슬롯 이름", placeholder: "label", spellcheck: "false"});
    await openDialog({
      title: "슬롯 만들기",
      input: name,
      body: [field("이름", name)],
      actions: [{value: "close", label: "닫기", dismiss: true}, {value: "slot", label: "만들기", primary: true}],
      onSubmit(value) {
        if (!validName(value)) throw new Error("영문 소문자·숫자·하이픈으로, 글자로 시작하세요.");
        setAttr(node, SLOT_ATTR, value, "component-slot");
      }
    });
  }

  function section(title, ...children) {
    return el("section", {class: "cp-section"}, el("h3", {class: "cp-title", text: title}), ...children);
  }

  function selfSection() {
    const root = masterRoot();
    if (!root) return null;
    const axes = el("input", {
      class: "ui-input cp-axes",
      "aria-label": "변형 축",
      placeholder: "size: sm|md|lg; intent: primary|neutral",
      spellcheck: "false",
      value: root.getAttribute(VARIANTS_ATTR) ?? ""
    });
    axes.addEventListener("change", () => {
      const text = formatVariants(parseVariants(axes.value));
      setAttr(root, VARIANTS_ATTR, text || null, "component-variants");
    });
    const sel = selectedModel();
    const inside = sel && sel !== root && root.contains(sel);
    return section(
        `마스터 · ${root.getAttribute(MASTER_ATTR)}`, field("변형 축", axes),
        el("div", {class: "cp-actions"},
           studioIconButton(
               icon("text"), sel?.hasAttribute(SLOT_ATTR) ? "슬롯 해제" : "고른 요소를 슬롯으로", () => markSlot(sel),
               {class: "ui-icon-quiet", disabled: inside ? null : ""})));
  }

  /** 미리보기 카드. 누르면 넣고, 캔버스로 끌면 놓은 자리에 넣는다. */
  function card({key, name, kind, srcdoc, run, tip, disabled, actions = [], meta = null}) {
    const main =
        el("button", {
          type: "button",
          class: "ins-main",
          "aria-label": `${name} 넣기`,
          "data-tip": tip ?? `${name}\n누르면 고른 요소 뒤에, 캔버스로 끌면 놓은 자리에 넣어요.`,
          disabled: disabled ? "" : null,
          onclick: () => run(null),
          onpointerdown: event => !disabled &&
              startInsertDrag(
                  event,
                  {frame: view.frame(), kind, label: name, instanceAttr: INSTANCE_ATTR, drop: target => run(target)})
        },
           previewThumb(key, srcdoc, kind), el("span", {class: "ins-name", text: name}), meta);
    return el(
        "div", {class: "ins-card", "data-kind": kind, "data-name": name}, main,
        actions.length ? el("div", {class: "ins-actions"}, ...actions) : null);
  }

  function blockCards() {
    const tokens = S.tokens?.css ?? "";
    return BLOCKS.filter(block => matches(block.name) || matches(block.id))
        .map(block => card({
               key: "block:" + block.id,
               name: block.name,
               kind: "block",
               srcdoc: previewDoc({html: block.html, css: block.css, tokens, kind: "block"}),
               run: drop => insertBlock(block, drop)
             }));
  }

  function masterCards(masters, state) {
    const tokens = S.tokens?.css ?? "";
    return [...masters.values()].filter(master => matches(master.name)).map(master => {
      const count = master.usage.reduce((sum, u) => sum + u.count, 0);
      const where = master.usage.map(u => `${u.path} · ${u.count}`).join("\n") || "쓰는 곳 없음";
      const html = instanceHtml(master);
      const self = master.name === state.self;
      return card({
        key: "master:" + master.name,
        name: master.name,
        kind: "component",
        srcdoc: previewDoc({html, css: componentCss(`<body>${html}</body>`, masters), tokens, kind: "component"}),
        run: drop => insert(master, drop),
        disabled: self,
        tip: self ? "이 문서가 이 컴포넌트의 마스터예요." : null,
        meta: el("span", {class: "ui-badge ins-uses", text: String(count), "data-tip": "쓰는 곳\n" + where}),
        actions: [
          studioIconButton(
              icon("grid"), "변형 매트릭스", () => view.openMatrix(master), {class: "ui-icon-quiet ui-icon-compact"}),
          studioIconButton(
              icon("external"), "마스터 열기", () => view.openFile(master.file),
              {class: "ui-icon-quiet ui-icon-compact"})
        ]
      });
    });
  }

  let pending = false;
  document.addEventListener(INSERT_DRAG_END, () => {
    if (!pending) return;
    pending = false;
    render();
  });
  function render() {
    if (insertDragActive()) return void (pending = true);
    const state = S.components;
    if (!state) return body.replaceChildren();
    const blocks = blockCards();
    const blockPart = [
      el("div", {class: "cp-tools"}, el("h3", {class: "cp-title", text: "섹션 블록"})),
      blocks.length ? el("div", {class: "ins-grid", "data-kind": "block"}, ...blocks) :
                      el("p", {class: "cp-note", text: "찾는 블록이 없어요."})
    ];
    if (!state.project)
      return body.replaceChildren(
          emptyState(icon("component"), "라이브러리 안 문서에서 컴포넌트를 쓸 수 있어요."), ...blockPart);
    const masters = view.masters();
    const {names, missing} = outdated(masters);
    const notices = [];
    if (names.length)
      notices.push(
          el("div", {class: "cp-notice"}, el("span", {text: `마스터와 달라진 인스턴스: ${names.join(", ")}`}),
             studioIconButton(icon("reset"), "마스터에 맞추기", syncAll, {class: "ui-icon-quiet"})));
    if (missing.length)
      notices.push(el("p", {class: "cp-note", text: `마스터가 없는 인스턴스: ${missing.join(", ")}`}));
    for (const {name, paths} of state.duplicates ?? [])
      notices.push(el("p", {class: "cp-note", text: `이름이 겹친 마스터 ${name}: ${paths.join(", ")}`}));
    const cards = masterCards(masters, state);
    body.replaceChildren(
        ...notices, ...[selfSection()].filter(Boolean),
        el("div", {class: "cp-tools"}, el("h3", {class: "cp-title", text: "컴포넌트"}),
           studioIconButton(icon("component"), "고른 요소로 컴포넌트 만들기", createMaster, {class: "ui-icon-quiet"})),
        cards.length     ? el("div", {class: "ins-grid", "data-kind": "component"}, ...cards) :
            masters.size ? el("p", {class: "cp-note", text: "찾는 컴포넌트가 없어요."}) :
                           emptyState(icon("component"), "아직 컴포넌트가 없어요. 요소를 고르고 컴포넌트로 만드세요."),
        ...blockPart);
  }

  return {render};
}
