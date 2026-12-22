import {studioElement as el} from "./studio-ui.mjs";
import {icon} from "./icons.mjs";

/** 자식이 없으면 expanded는 null. 도구는 데이터와 선택·펼침 상태를 소유한다. */
export function treeNode({label, glyph, selected = false, expanded = null, onToggle, onPick}) {
  const toggle = el("button", {type: "button", class: "tree-toggle ui-tree-toggle", onclick: onToggle});
  const name = el("span", {class: "tree-name", text: label});
  const pick =
      el("button", {type: "button", class: "tree-pick ui-tree-item", "data-tip": label, onclick: onPick}, glyph, name);
  const row = el("div", {class: "tree-row ui-tree-row"}, toggle, pick);
  const item =
      el("div", {class: "tree-item", role: "treeitem", "aria-label": label, "aria-selected": String(selected)}, row);
  let state, group;
  function setExpanded(open, reveal = false) {
    if (open === state) return;
    state = open;
    syncGroup(reveal);
    toggle.disabled = open == null;
    if (open == null) {
      item.removeAttribute("aria-expanded");
      toggle.setAttribute("aria-hidden", "true");
      toggle.removeAttribute("aria-label");
      toggle.replaceChildren();
    } else {
      item.setAttribute("aria-expanded", String(open));
      toggle.removeAttribute("aria-hidden");
      toggle.setAttribute("aria-label", label + " 하위 요소 " + (open ? "접기" : "펼치기"));
      toggle.replaceChildren(icon(open ? "chevron-down" : "chevron-right"));
    }
  }
  function syncGroup(reveal) {
    if (!group) return;
    group.hidden = !state;
    // 긴 목록은 화면 밖 행마다 애니메이션을 만들지 않고 그룹 단위로 펼친다.
    const rows = state && reveal ? group.querySelectorAll(".tree-row") : [];
    const batch = rows.length > 100;
    group.classList.toggle("tree-reveal-group", batch);
    group.classList.toggle("tree-reveal", rows.length > 0 && !batch);
    if (!batch)
      for (const [i, child] of rows.entries())
        child.style.setProperty("--reveal-index", Math.min(i, 6));
  }
  function attach(items, reveal = false) {
    group = el("div", {class: "tree-children", role: "group"}, ...items);
    item.append(group);
    syncGroup(reveal);
    return group;
  }
  setExpanded(expanded);
  return {item, row, pick, toggle, attach, setExpanded};
}

// 행마다 뒤쪽 형제를 CSS로 검색하지 않고, 가리키거나 포커스한 줄 앞의 연결선만 바꾼다.
function bindTreePath(root, enter, leave, marker) {
  function rowOf(target) {
    const row = target?.closest?.(".tree-row");
    return row && root.contains(row) ? row : null;
  }
  function update(from, to) {
    if (from === to) return;
    const previous = from?.parentElement, next = to?.parentElement;
    const shared = previous && next && previous.parentElement === next.parentElement;
    // 같은 그룹이면 두 줄 사이의 구간만 바꾼다.
    const extendsPath = shared && (previous.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING);
    function mark(item, stop, on) {
      if (!item?.parentElement?.classList.contains("tree-children")) return;
      for (let n = item.previousElementSibling; n; n = n.previousElementSibling) {
        n.classList.toggle(marker, on);
        if (n === stop) break;
      }
    }
    if (!extendsPath) mark(previous, next, false);
    if (!shared || extendsPath) mark(next, previous, true);
  }
  root.addEventListener(enter, event => {
    if (!rowOf(event.relatedTarget)) update(null, rowOf(event.target));
  });
  root.addEventListener(leave, event => update(rowOf(event.target), rowOf(event.relatedTarget)));
}

/** 다시 그려지는 트리와 검색으로 일부 행만 보이는 트리에서 같은 키 동작을 쓴다. */
export function bindTree(root) {
  root.classList.add("ui-tree");
  bindTreePath(root, "pointerover", "pointerout", "before-hover");
  bindTreePath(root, "focusin", "focusout", "before-focus");
  root.setAttribute("role", "tree");
  const rows = () => [...root.querySelectorAll(".tree-pick")].filter(p => !p.closest("[hidden]"));
  root.addEventListener("keydown", event => {
    const pick = event.target.closest(".tree-pick");
    if (!pick || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const item = pick.closest(".tree-item");
    const list = rows(), index = list.indexOf(pick);
    let next;
    switch (event.key) {
      case "ArrowUp":
        next = list[index - 1];
        break;
      case "ArrowDown":
        next = list[index + 1];
        break;
      case "Home":
        next = list[0];
        break;
      case "End":
        next = list.at(-1);
        break;
      case "ArrowRight":
      case "ArrowLeft": {
        const right = event.key === "ArrowRight";
        if (item.getAttribute("aria-expanded") === String(!right)) {
          item.querySelector(":scope > .tree-row > .tree-toggle").click();
          next = rows()[index];
        } else if (right) {
          if (list[index + 1] && item.contains(list[index + 1])) next = list[index + 1];
        } else
          next = item.parentElement.closest(".tree-item")?.querySelector(".tree-pick");
        break;
      }
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    next?.focus();
  });
}

/** 같은 행과 이벤트를 유지하면서 부모 그룹과 평면 목록 사이를 전환한다. */
export function arrangeTree(tree, roots, nodes, flat) {
  tree.classList.toggle("ui-tree-flat", flat);
  if (flat) {
    tree.replaceChildren(...nodes.map(n => n.item));
    for (const node of nodes)
      node.setExpanded(null);
  } else {
    for (const n of nodes)
      n.group?.replaceChildren(...n.children.map(c => c.item));
    tree.replaceChildren(...roots.map(n => n.item));
  }
}
