// project-tree.mjs — 프로젝트 폴더를 실제 파일 그대로 보여 주는 트리. 가상 폴더는 없다.
// 폴더는 펼칠 때 읽는다. 폴더 줄을 누르면 펼치고 접으며, 파일 줄을 누르거나 Enter를 누르면 open(항목)을 부른다.
// 검색은 프로젝트 전체에서 이름으로 찾은 평면 목록이고, 지우면 펼침과 선택을 그대로 되살린다.
// move를 주면 줄을 폴더 줄(파일 줄이면 그 폴더, 빈 곳이면 맨 위)로 끌어 옮긴다. 접힌 폴더 위에 머물면 펼친다.
// 항목(.tree-item)에는 data-path(절대 경로)와 data-kind(file·folder)가 붙는다. 오른쪽 클릭 메뉴는 쓰는 쪽이 붙인다.
import {bindFileDrag, isInside, parentOf} from "./file-drag.mjs";
import {fileIconName, icon} from "./icons.mjs";
import {bindTree, treeNode} from "./tree.mjs";
import {emptyState, studioElement as el} from "./studio-ui.mjs";

/**
 * @param {object} options
 * @param {string} options.label 트리 이름(화면 읽기용)
 * @param {(dir: string, find?: string) => Promise<{entries: object[], truncated?: boolean}>} options.list
 *   폴더 하나의 항목, find를 주면 프로젝트 전체 검색 결과. 항목: { name, path, rel, kind: "folder"|"file" }
 * @param {(entry: object) => void} options.open 파일을 고를 때
 * @param {(error: Error) => void} [options.failed] 폴더를 읽지 못했을 때
 * @param {(path: string, dir: string) => void} [options.move] 항목을 폴더로 끌어 놓았을 때
 * @param {(path: string) => boolean} [options.canMove] 끌 수 있는 항목인지(기본은 전부)
 * @param {(dir: string) => boolean} [options.pickFolder] 폴더 이름을 눌렀을 때. true면 펼치기만 하고 접지 않는다
 * @param {() => void} [options.refreshed] 파일이 바뀌어 다시 읽은 뒤
 * @returns {{root: HTMLElement, load: (dir: string) => Promise<void>, refresh: () => Promise<void>,
 *   search: (text: string) => Promise<void>, setCurrent: (path: string|null) => void,
 *   expand: (dir: string) => Promise<void>, setCut: (path: string|null) => void}}
 *   expand는 그 폴더까지 펼치고 다시 읽는다. setCut은 잘라낸 항목을 흐리게 보인다
 */
export function createProjectTree({
  label,
  list,
  open,
  failed = () => {},
  move = null,
  canMove = () => true,
  pickFolder = () => false,
  refreshed = () => {}
}) {
  const root = el("div", {"aria-label": label});
  bindTree(root);
  const expanded = new Set();  // 펼친 폴더 경로
  let base = null, current = null, cut = null, query = "", generation = 0;

  function mark({item, row}, entry) {
    item.dataset.path = entry.path;
    item.dataset.kind = entry.kind;
    if (entry.path === cut) item.dataset.cut = "";
    if (move && canMove(entry.path)) row.draggable = true;
  }

  function fileNode(entry, name = entry.name) {
    const node = treeNode({
      label: name,
      glyph: icon(fileIconName(entry.name)),
      selected: entry.path === current,
      onPick: () => open(entry)
    });
    mark(node, entry);
    return node.item;
  }

  function folderNode(entry) {
    const open = expanded.has(entry.path);
    const node = treeNode({
      label: entry.name,
      glyph: icon(open ? "folder-open" : "folder"),
      expanded: open,
      selected: entry.path === current,
      onToggle: () => toggle(),
      onPick: () => {
        if (!pickFolder(entry.path) || !expanded.has(entry.path)) void toggle();
      }
    });
    mark(node, entry);
    let group = null;
    async function fill() {
      const items = await children(entry.path);
      if (!items) return;
      if (group)
        group.replaceChildren(...items);
      else
        group = node.attach(items);
    }
    function show(open) {
      node.pick.querySelector(".ic").replaceWith(icon(open ? "folder-open" : "folder"));
      node.setExpanded(open);
    }
    // 펼치기는 목록을 읽은 뒤에 보인다. 읽는 사이 다시 접었으면 늦게 온 목록은 채우기만 하고 펼치지 않는다.
    async function toggle() {
      if (expanded.has(entry.path)) {
        expanded.delete(entry.path);
        return show(false);
      }
      expanded.add(entry.path);
      await fill();
      show(expanded.has(entry.path));
    }
    if (open) fill();
    return node.item;
  }

  async function children(dir) {
    try {
      const {entries} = await list(dir);
      return entries.map(entry => (entry.kind === "folder" ? folderNode(entry) : fileNode(entry)));
    } catch (error) {
      failed(error);
      return null;
    }
  }

  async function render() {
    const request = ++generation;
    if (!base) return root.replaceChildren();
    if (!query) {
      const items = await children(base);
      if (request !== generation || !items) return;
      root.classList.remove("ui-tree-flat");
      return root.replaceChildren(...items);
    }
    let result;
    try {
      result = await list(base, query);
    } catch (error) {
      return failed(error);
    }
    if (request !== generation) return;
    root.classList.add("ui-tree-flat");
    root.replaceChildren(...(
        result.entries.length ?
            result.entries.map(entry => (entry.kind === "folder" ? folderNode(entry) : fileNode(entry, entry.rel))) :
            [emptyState(icon("search"), "찾는 파일이 없어요")]));
  }

  function expandTo(path) {
    for (let i = base.length + 1; i < path.length; i++)
      if (path[i] === "/" || path[i] === "\\") expanded.add(path.slice(0, i));
  }

  if (move)
    bindFileDrag(root, {
      pathAt: node => node.closest(".tree-item")?.dataset.path ?? null,
      folderAt(node) {
        const item = node.closest(".tree-item");
        const dir = !item ? base : item.dataset.kind === "folder" ? item.dataset.path : parentOf(item.dataset.path);
        const folder = [...root.querySelectorAll(".tree-item")].find(other => other.dataset.path === dir);
        return {dir, node: folder ?? root};
      },
      move,
      hover: node => {
        if (node.getAttribute("aria-expanded") === "false")
          node.querySelector(":scope > .tree-row > .tree-toggle").click();
      }
    });

  return {
    root,
    async expand(dir) {
      if (isInside(dir, base) && dir !== base) {
        expandTo(dir);
        expanded.add(dir);
      }
      await render();
      refreshed();
    },
    setCut(path) {
      cut = path;
      for (const item of root.querySelectorAll(".tree-item"))
        item.toggleAttribute("data-cut", item.dataset.path === path);
    },
    async load(dir) {
      if (dir !== base) expanded.clear();
      base = dir;
      query = "";
      await render();
    },
    async refresh() {
      await render();
      refreshed();
    },
    async search(text) {
      query = String(text ?? "").trim();
      await render();
    },
    setCurrent(path) {
      current = path;
      // 시작 문서와 새 문서는 트리에서 누르기 전에 열릴 수 있다.
      if (base && path && !query && path.startsWith(base) && /[\\/]/.test(path[base.length])) {
        const before = expanded.size;
        expandTo(path);
        if (expanded.size !== before) {
          void render();
          return;
        }
      }
      for (const item of root.querySelectorAll(".tree-item"))
        item.setAttribute("aria-selected", String(item.dataset.path === path));
    },
  };
}
