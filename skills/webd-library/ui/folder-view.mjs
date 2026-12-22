// folder-view.mjs — 가상 폴더 하나를 썸네일 카드로 보인다(jbro-studio 통합 화면의 카드 보기와 같은 코드).
// 경로는 홈이 정한 가상 경로다: 맨 위는 "", 폴더는 "/폴더/하위", 문서는 "<폴더 경로>/<인코딩한 상대 경로>".
// 썸네일은 화면에 들어온 카드만, 한 번에 몇 개씩 요청한다(그리는 동안 다른 요청이 밀리지 않게).
import {searchField} from "/kit/form-fields.mjs";
import {bindFileDrag, isInside, parentOf} from "/kit/file-drag.mjs";
import {fileIconName, icon} from "/kit/icons.mjs";
import {emptyState, studioElement as el, studioIconButton} from "/kit/studio-ui.mjs";

const REQUESTS = 3;
const typeIcon = path => icon(fileIconName(path));

/** 화면에 보이는 카드의 썸네일을 차례로 부른다. @param {(path: string) => Promise<string|null>} thumb */
function createThumbLoader(thumb) {
  const visible = new Set(),
        urls = new Map();  // 경로 → 마지막으로 본 주소. 다시 그릴 때 아이콘이 깜빡이지 않게 먼저 보인다
  let active = 0;
  const seen = new IntersectionObserver(changes => {
    for (const {target, isIntersecting} of changes) {
      if (isIntersecting)
        visible.add(target);
      else
        visible.delete(target);
    }
    next();
  }, {rootMargin: "200px"});
  const wanted = new WeakMap();  // 카드 → 지금 보여야 할 주소. 늦게 읽힌 예전 그림이 새 결과를 덮지 않게
  function paint(tile, url) {
    const picture = tile.querySelector(".ui-tile-picture"), image = picture.querySelector("img");
    wanted.set(tile, url);
    if (!url) return void (image && picture.replaceChildren(typeIcon(tile.dataset.path)));
    if (image?.getAttribute("src") === url) return;
    const next = el("img", {src: url, alt: ""});
    const settle = shown => () => {
      if (wanted.get(tile) === url) picture.replaceChildren(shown ? next : typeIcon(tile.dataset.path));
    };
    next.addEventListener("load", settle(true), {once: true});
    next.addEventListener("error", settle(false), {once: true});
  }
  async function next() {
    if (active >= REQUESTS || !visible.size) return;
    const [tile] = visible, {path} = tile.dataset;
    visible.delete(tile);
    seen.unobserve(tile);
    active++;
    void next();
    try {
      const url = await thumb(path);
      if (url)
        urls.set(path, url);
      else
        urls.delete(path);
      paint(tile, url);
    } catch {  // 썸네일이 없어도 파일은 다룰 수 있다. 바뀌기 전 그림 대신 형식 아이콘을 보인다
      urls.delete(path);
      paint(tile, null);
    } finally {
      active--;
      void next();
    }
  }
  return {
    reset() {
      seen.disconnect();
      visible.clear();
    },
    add(tile) {
      paint(tile, urls.get(tile.dataset.path));
      seen.observe(tile);
    }
  };
}

/**
 * @param {object} options
 * @param {(dir: string) => Promise<{entries: object[]}>} options.list 폴더 하나의 항목(트리와 같은 것)
 * @param {(path: string) => Promise<string|null>} options.thumb 썸네일 주소, 없으면 null
 * @param {() => {root: string, name: string}} options.project
 * @param {(path: string) => void} options.open 파일을 고를 때
 * @param {(dir: string) => void} options.newFolder
 * @param {(path: string, dir: string) => void} options.move
 * @param {(path: string) => boolean} options.canMove
 * @param {(dir: string) => void} options.shown 보는 폴더가 바뀌었을 때(탭 이름·트리 표시)
 * @param {(error: Error) => void} options.failed
 * @returns {{root: HTMLElement, grid: HTMLElement, dir: () => string|null, show: (dir: string) => Promise<void>,
 *   refresh: () => Promise<void>, follow: (from: string, to: string) => void, setCut: (path: string|null) => void}}
 */
export function createFolderView({list, thumb, project, open, newFolder, move, canMove, shown, failed}) {
  const crumbs = el("nav", {class: "folder-crumbs", "aria-label": "폴더 위치"});
  const search = searchField("이 폴더에서 찾기");
  const grid = el("div", {class: "folder-grid", role: "group"});
  const root =
      el("div", {class: "folder-view"},
         el("div", {class: "folder-bar"}, crumbs, search.root,
            studioIconButton(icon("folder-plus"), "새 폴더", () => newFolder(dir), {class: "ui-icon-quiet"})),
         grid);
  const loader = createThumbLoader(thumb);
  let dir = null, entries = [], cut = null, last = null, generation = 0;
  const tiles = () => [...grid.querySelectorAll(".ui-tile")];

  function drawCrumbs() {
    const base = project().root, rest = dir.slice(base.length).split(/[\\/]/).filter(Boolean);
    const crumb = (path, name, isLast) => isLast ?
        el("strong", {text: name, "aria-current": "page"}) :
        el("button", {type: "button", class: "ui-control ui-quiet", "data-path": path, onclick: () => show(path)},
           name);
    const parts = [crumb(base, project().name, !rest.length)];
    let path = base;
    for (const [index, name] of rest.entries()) {
      path += (base.includes("\\") ? "\\" : "/") + name;
      parts.push(icon("chevron-right"), crumb(path, name, index === rest.length - 1));
    }
    crumbs.replaceChildren(...parts);
  }

  function tileOf(entry) {
    const isFolder = entry.kind === "folder";
    const pick = () => {
      if (isFolder) return show(entry.path);
      last = entry.path;
      for (const tile of tiles())
        mark(tile);
      open(entry.path);
    };
    const tile =
        el("button", {
          type: "button",
          class: "ui-tile",
          "data-path": entry.path,
          "data-kind": entry.kind,
          "data-tip": entry.name,
          draggable: canMove(entry.path) ? "true" : null,
          onclick: pick
        },
           el("span", {class: "ui-tile-picture"}, isFolder ? icon("folder") : typeIcon(entry.path)),
           el("span", {class: "ui-tile-name", text: entry.name}));
    mark(tile);
    return tile;
  }
  function mark(tile) {
    tile.toggleAttribute("data-cut", tile.dataset.path === cut);
    if (tile.dataset.path === last)
      tile.setAttribute("aria-current", "true");
    else
      tile.removeAttribute("aria-current");
  }

  function draw() {
    const query = search.input.value.trim().toLowerCase();
    const found = entries.filter(entry => entry.name.toLowerCase().includes(query));
    const focused = document.activeElement?.closest(".ui-tile")?.dataset.path, top = grid.scrollTop;
    loader.reset();
    grid.classList.toggle("is-empty", !found.length);
    if (!found.length) {
      grid.replaceChildren(
          query ? emptyState(icon("search"), "찾는 파일이 없어요") : emptyState(icon("folder-open"), "빈 폴더예요"));
      return;
    }
    const made = found.map(tileOf);
    grid.replaceChildren(...made);
    grid.scrollTop = top;
    for (const tile of made) {
      tile.tabIndex = -1;
      if (tile.dataset.kind === "file") loader.add(tile);
    }
    const start = made.find(tile => tile.dataset.path === (focused ?? last)) ?? made[0];
    start.tabIndex = 0;
    if (focused) start.focus({preventScroll: true});
  }

  async function load() {
    const request = ++generation;
    // 보던 폴더가 사라졌으면(이름 바꾸기·휴지통) 남아 있는 상위 폴더를 보인다.
    for (let path = dir;; path = parentOf(path)) {
      try {
        const result = await list(path);
        if (request !== generation) return;
        entries = result.entries;
        if (path !== dir) {
          dir = path;
          shown(dir);
        }
        break;
      } catch (error) {
        if (request !== generation) return;
        if (error.status === 404 && isInside(path, project().root) && path !== project().root) continue;
        entries = [];
        failed(error);
        break;
      }
    }
    drawCrumbs();
    draw();
  }

  async function show(path) {
    if (path !== dir) {
      dir = path;
      search.input.value = "";
      grid.scrollTop = 0;
      shown(dir);
    }
    await load();
  }

  search.input.addEventListener("input", draw);
  grid.addEventListener("focusin", event => {
    const focused = event.target.closest(".ui-tile");
    if (!focused) return;
    for (const tile of tiles())
      tile.tabIndex = tile === focused ? 0 : -1;
  });
  grid.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const all = tiles(), index = all.indexOf(event.target.closest(".ui-tile"));
    if (index < 0) return;
    const columns = all.filter(tile => tile.offsetTop === all[0].offsetTop).length;
    const step = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns}[event.key];
    const target = event.key === "Home" ? all[0] : event.key === "End" ? all.at(-1) : all[index + step];
    if (!target) return;
    event.preventDefault();
    target.focus();
  });
  bindFileDrag(root, {
    pathAt: node => node.closest(".ui-tile")?.dataset.path ?? null,
    folderAt(node) {
      const place = node.closest(".ui-tile[data-kind=\"folder\"], .folder-crumbs [data-path]");
      if (place) return {dir: place.dataset.path, node: place};
      return node.closest(".folder-grid") ? {dir, node: grid} : null;
    },
    move,
    hover: node => {
      if (node.dataset.path) void show(node.dataset.path);
    }
  });

  return {
    root,
    grid,
    dir: () => dir,
    show,
    refresh: load,
    /** 보던 폴더나 그 상위 폴더의 이름이 바뀌었으면 새 경로로 따라간다. 화면은 다음 refresh에서 바뀐다 */
    follow(from, to) {
      if (!dir || !isInside(dir, from)) return;
      dir = to + dir.slice(from.length);
      shown(dir);
    },
    setCut(path) {
      cut = path;
      for (const tile of tiles())
        mark(tile);
    }
  };
}
