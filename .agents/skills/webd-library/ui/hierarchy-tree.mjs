import {bindTree, treeNode} from "/kit/tree.mjs";
import {bindTreeDrag} from "/kit/tree-drag.mjs";
import {elementIcon} from "/kit/element-heading.mjs";
import {studioElement as el} from "/kit/studio-ui.mjs";
import {icon as uiIcon} from "/kit/icons.mjs";

/** 미리보기의 요소와 펼쳐진 계층 행을 연결한다. @param {object} view @returns {object} */
export function createHierarchyTree(view) {
  const {
    root,
    S,
    ID,
    CLIP_KEY,
    COMPONENT_ATTR,
    MASTER_ATTR = "data-webd-master",
    HIDDEN_ATTR,
    treeExpansion,
    label,
    select,
    pathOf,
    resolvePath,
    readClip,
    startRename,
    selectedElements,
    openMenu,
    toggleHidden,
    dragGroup,
    canMoveTo,
    moveTo
  } = view;
  let treeItems = new WeakMap();
  let cut = null;

  function syncSelection(previous, nodes, focusNode) {
    // 이미 펼친 가지에서 선택만 바뀌면 행과 포커스, 스크롤 위치를 유지한다.
    if (nodes.some(node => !treeItems.get(node)?.isConnected)) {
      for (const node of nodes) {
        for (let n = node.parentElement; n && n !== view.doc.documentElement; n = n.parentElement)
          treeExpansion.set(pathOf(n).join("."), true);
      }
      renderTree();
    } else {
      for (const node of previous)
        if (node !== S.selected && !S.secondary.has(node)) treeItems.get(node)?.setAttribute("aria-selected", "false");
      for (const node of nodes)
        treeItems.get(node).setAttribute("aria-selected", "true");
    }
    if (focusNode) treeItems.get(focusNode)?.querySelector(":scope > .tree-row > .tree-pick")?.focus();
  }

  function updateTreeEye(item, node) {
    const eye = item.querySelector(":scope > .tree-row > .tree-eye");
    if (!eye || !node) return;
    const hidden = node.hasAttribute(HIDDEN_ATTR);
    const parent = node.parentElement?.closest(`[${HIDDEN_ATTR}]`);
    const action = hidden ? "보이기" : "숨기기";
    const reason = parent ? `상위 요소 ${label(parent)}에서 숨김` : "";
    item.classList.toggle("is-hidden", hidden);
    item.classList.toggle("in-hidden", !hidden && Boolean(parent));
    eye.classList.toggle("on", hidden);
    eye.setAttribute("aria-pressed", String(hidden));
    eye.setAttribute("aria-label", [label(node), action, reason].filter(Boolean).join(" "));
    eye.dataset.tip = parent ? `${reason}\n${
                                   hidden ? "이 요소의 숨김을 해제해요. 상위 요소를 표시하면 함께 보여요." :
                                            "이 요소도 따로 숨겨요. 상위 요소를 표시해도 계속 숨겨져요."}` :
        hidden ? "보이기\n숨긴 요소를 다시 보이게 해요." :
                 "숨기기\n편집기 화면과 내보내기에서 숨겨요.";
    const glyph = hidden || parent ? "eye-off" : "eye";
    if (eye.dataset.eyeIcon !== glyph) {
      eye.dataset.eyeIcon = glyph;
      eye.replaceChildren(uiIcon(glyph));
    }
  }

  function refreshLabels(records) {
    for (const node of new Set(records.map(record => record.target))) {
      const item = treeItems.get(node);
      if (!item) continue;
      const name = label(node);
      item.setAttribute("aria-label", name);
      const pick = item.querySelector(":scope > .tree-row > .tree-pick");
      if (pick) {
        pick.querySelector(".tree-name").textContent = name;
        pick.dataset.tip = name;
        if (node.hasAttribute(COMPONENT_ATTR)) labelComponent(item, pick, node);
      }
      if (item.hasAttribute("aria-expanded"))
        item.querySelector(":scope > .tree-row > .tree-toggle")
            .setAttribute("aria-label", name + " 하위 요소 " + (item.ariaExpanded === "true" ? "접기" : "펼치기"));
      updateTreeEye(item, node);
      if (node.hasAttribute(HIDDEN_ATTR))
        for (const child of node.querySelectorAll("*")) {
          const row = treeItems.get(child);
          if (row) updateTreeEye(row, child);
        }
    }
  }

  function labelComponent(item, pick, node) {
    const component = "컴포넌트 " + node.getAttribute(COMPONENT_ATTR);
    item.setAttribute("aria-label", label(node) + ", " + component);
    pick.dataset.tip = label(node) + "\n" + component;
  }

  function cutPath() {
    const clip = readClip();
    return clip?.cut && clip.from === ID ? clip.cut.path.join(".") : null;
  }

  window.addEventListener("storage", event => {
    if (event.key !== CLIP_KEY && event.key !== null) return;
    if (cut) treeItems.get(resolvePath(cut.split(".").map(Number)))?.classList.remove("is-cut");
    cut = cutPath();
    if (cut) treeItems.get(resolvePath(cut.split(".").map(Number)))?.classList.add("is-cut");
  });

  function renderTree() {
    treeItems = new WeakMap();
    if (!view.doc?.body) {
      root.replaceChildren();
      return;
    }
    cut = cutPath();
    function branch(node, path) {
      // 숨긴 태그도 원본 경로의 인덱스에는 포함한다. 형제 목록을 행마다 다시 복제하지 않는다.
      const children = [];
      let index = 0;
      for (let child = node.firstElementChild; child; child = child.nextElementSibling) {
        if (!["SCRIPT", "STYLE", "TEMPLATE"].includes(child.tagName)) children.push([child, index]);
        index++;
      }
      let expanded = treeExpansion.get(path) ?? !node.matches("svg defs");
      let group;
      function showChildren() {
        if (group)
          item.append(group);
        else
          group = attach(children.map(([child, i]) => branch(child, path + "." + i)));
      }
      const {item, row, pick, attach, setExpanded} = treeNode({
        label: label(node),
        glyph: elementIcon(node),
        selected: node === S.selected || S.secondary.has(node),
        expanded: children.length ? expanded : null,
        onPick: event => select(node, true, event),
        onToggle: () => {
          expanded = !expanded;
          treeExpansion.set(path, expanded);
          // 접힌 행은 범위 선택과 키보드 이동에서 제외하고, 다시 펼칠 때 그대로 붙인다.
          if (expanded)
            showChildren();
          else
            group.remove();
          setExpanded(expanded, true);
        },
      });
      treeItems.set(node, item);
      item.dataset.path = path;
      if (node.hasAttribute?.(COMPONENT_ATTR)) {
        row.classList.add("is-component");
        pick.append(el("span", {class: "tree-comp", "aria-hidden": "true"}, uiIcon("instance")));
        labelComponent(item, pick, node);
      } else if (node.hasAttribute?.(MASTER_ATTR)) {
        row.classList.add("is-component", "is-master");
        pick.append(el("span", {class: "tree-comp", "aria-hidden": "true"}, uiIcon("component")));
        item.setAttribute("aria-label", label(node) + ", 마스터 " + node.getAttribute(MASTER_ATTR));
        pick.dataset.tip = label(node) + "\n마스터 " + node.getAttribute(MASTER_ATTR);
      }
      if (node !== view.doc.body)
        pick.ondblclick = (e) => {
          e.preventDefault();
          select(node, true);
          startRename(pathOf(node));
        };
      row.oncontextmenu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!selectedElements().includes(node)) select(node, true);
        openMenu(e.clientX, e.clientY, node);
      };
      if (path === cut) item.classList.add("is-cut");
      if (node !== view.doc.body) {
        const eye = document.createElement("button");
        eye.type = "button";
        eye.className = "tree-eye ui-icon-button ui-icon-quiet ui-icon-compact";
        eye.onclick = (e) => {
          e.stopPropagation();
          toggleHidden(pathOf(node));
        };
        row.append(eye);
      }
      if (node !== view.doc.body) updateTreeEye(item, node);
      if (children.length && expanded) showChildren();
      return item;
    }
    root.replaceChildren(branch(view.doc.body, pathOf(view.doc.body).join(".")));
  }

  bindTree(root);
  const nodeOf = item => resolvePath(item.dataset.path.split(".").map(Number));
  let dragged = [];
  bindTreeDrag(root, {
    // 접힌 가지 안의 요소는 줄이 없어도 함께 옮겨야 하므로 요소는 따로 기억한다.
    sources(item) {
      dragged = dragGroup(nodeOf(item));
      return dragged.map(node => treeItems.get(node)).filter(Boolean);
    },
    canDrop: (_, target, place) => canMoveTo(dragged, nodeOf(target), place),
    drop(_, target, place) {
      if (target.isConnected && moveTo(dragged, nodeOf(target), place))
        treeItems.get(S.selected)?.querySelector(".tree-pick").focus();
    }
  });
  return {renderTree, syncSelection, updateTreeEye, refreshLabels};
}
