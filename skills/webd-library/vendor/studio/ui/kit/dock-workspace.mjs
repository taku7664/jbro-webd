import {
  validLayout,
  addMissingPanels,
  allGroups,
  groups,
  movePanel,
  moveGroup,
  fitBox,
  workspaceEdge,
} from "./dock-layout.mjs";
import {setupTabStrip} from "./studio-tabs.mjs";
import {attachDragHandle} from "./studio-ui.mjs";
import {icon} from "./icons.mjs";
import {composeMenu} from "./context-menu.mjs";

/** 머리글 높이·묶음 사이 틈·바깥 여백은 작업 영역의 토큰(--dock-head, --dock-gap, --dock-inset)에서 읽는다. */
function dockMetrics(work) {
  const css = getComputedStyle(work), read = (name, fallback) => {
    const value = parseFloat(css.getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };
  return {head: read("--dock-head", 28), gap: read("--dock-gap", 5), inset: read("--dock-inset", 0)};
}
function el(tag, cls) {
  const node = document.createElement(tag);
  node.className = cls;
  return node;
}
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function position(node, r, z) {
  Object.assign(node.style, {
    left: r.x + "px",
    top: r.y + "px",
    width: r.w + "px",
    height: r.h + "px",
    zIndex: String(z),
  });
}
/**
 * 도킹 작업 영역. 도구가 넘기는 설정:
 *   panels        { 키: { title, selector?, minWidth?, minHeight? } } 최소 크기는 도킹 헤더를 포함한다.
 *   initialLayout (너비, legacy) => 처음 배치
 *   storageKey    배치를 저장할 localStorage 키(null이면 호출자가 dock-layout-edit로 관리)
 *   legacy        (work) => 옛 배치 값(처음 배치에 넘김). 없으면 {}
 *   tabStrip      { selector, label } 좁은 화면에서 탭을 되돌려 놓을 원래 탭 줄. 없으면 없음
 *   narrow        { fixed: [늘 보이는 키], tab: 기본 탭 } 좁은 화면에서 탭 하나만 보일 때. 없으면 모든 패널이 보인다
 *   resetTab      배치 초기화 뒤 열 탭
 *   onNarrow / onDock  좁은 화면으로 바뀔 때 / 도킹으로 돌아올 때 부른다(bodies, work를 넘김)
 *   tabMenu       (항목[], 맥락) => 항목[] 패널 탭 오른쪽 클릭 메뉴를 고친다. 기본 항목 id: float·split(split-left/-right/-top/-bottom)·reset.
 *                 맥락: { key, title, floating, tabs(같은 그룹의 키), workspace(이 함수가 돌려주는 값) }.
 *                 이 문서 전체에 붙이려면 extendMenu("dock-tab", 함수)(context-menu.mjs).
 * 작업 영역(work)에서 배치가 바뀌면 'dock-layout-edit' 이벤트(detail: {before, next})를 보낸다.
 */
export function createDockWorkspace(work, activate, changed, {
  panels,
  initialLayout,
  storageKey,
  legacy = () => ({}),
  tabStrip = null,
  narrow = {},
  resetTab,
  onNarrow,
  onDock,
  tabMenu = null,
}) {
  const panelKeys = Object.keys(panels);
  const fixed = narrow.fixed || [];
  const mobile = matchMedia("(max-width:900px)");
  const original = tabStrip ? work.querySelector(tabStrip.selector) : null;
  const bodies = {}, tabs = {}, units = {}, wasHidden = {};
  const order = original ? [...original.children] : [];
  for (const key of panelKeys) {
    bodies[key] = work.querySelector(panels[key].selector || "#pane-" + key);
    const tab = document.getElementById("tab-" + key) || el("button", "");
    if (!tab.id) {
      tab.type = "button";
      tab.id = "tab-" + key;
      tab.textContent = panels[key].title;
      tab.setAttribute("role", "tab");
    }
    if (!bodies[key].id) bodies[key].id = "pane-" + key;
    wasHidden[key] = bodies[key].hidden;  // dispose가 되돌릴 처음 보임 상태
    tab.setAttribute("aria-controls", bodies[key].id);
    tab.dataset.panel = key;
    tabs[key] = tab;
    units[key] = tab.closest(".ui-tab-group") || tab;
    tab.onclick = () => activate(key, true);
  }
  if (original) setupTabStrip(original, tabStrip.label, activate);
  // 목록 화면이 먼저 떠서 작업 영역이 숨겨져(display:none) 있으면 폭이 0이므로 창 폭으로 처음 배치를 잡는다.
  const width = () => work.clientWidth || window.innerWidth;
  const saved = addMissingPanels(storageKey == null ? null : read(storageKey), panelKeys, resetTab ?? narrow?.tab);
  let layout = validLayout(saved, panelKeys) ? saved : initialLayout(Math.max(width(), 1000), legacy(work) || {});
  const owner = (key) => allGroups(layout).find((g) => g.tabs.includes(key));
  const floating = (g) => layout.floats.find((f) => groups(f.node).includes(g));
  let previousLayout = JSON.stringify(layout);
  const save = () => {
    try {
      if (storageKey != null) localStorage.setItem(storageKey, JSON.stringify(layout));
    } catch {}
    const next = JSON.stringify(layout);
    if (next !== previousLayout) {
      const before = previousLayout;
      previousLayout = next;
      work.dispatchEvent(new CustomEvent("dock-layout-edit", {detail: {before, next}}));
    }
  };
  let smallTab = narrow.tab, regions = [], action = null, suppressClick = false;
  // 패널 키 → 내용 높이(px). 세로 분할의 아래쪽에 그 패널만 있으면 비율 대신 이 높이로 접는다.
  const fitted = {};
  const layer = el("div", "dock-chrome"), preview = el("div", "dock-preview");
  const guides = el("div", "dock-guides");
  guides.hidden = true;
  guides.setAttribute("aria-hidden", "true");
  const directions = {left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1], center: [0, 0]};
  const markers = [];
  for (const scope of ["workspace", "panel"]) {
    for (const [side, [dx, dy]] of Object.entries(directions)) {
      if (scope === "workspace" && side === "center") continue;
      const marker = el("span", "dock-marker");
      Object.assign(marker.dataset, {scope, side});
      guides.append(marker);
      markers.push({scope, side, dx, dy, marker});
    }
  }
  work.append(layer, preview, guides);
  preview.hidden = true;
  const headers = new Map(), handles = new Map(), frames = new Map(), cards = new Map();
  // 묶음마다 열린 탭은 하나씩 있지만, 작업 포커스는 탭과 본문을 합쳐 한 곳에만 있다.
  // 캔버스처럼 DOM 포커스를 받지 않는 본문도 포함하고 도킹 기록에는 넣지 않는다.
  let focusedHeader = null;
  function highlight(group) {
    const next = headers.get(group) ?? null;
    if (focusedHeader === next) return;
    focusedHeader?.classList.remove("is-focused");
    focusedHeader = next;
    focusedHeader?.classList.add("is-focused");
  }
  function groupAt(target) {
    if (mobile.matches || !work.contains(target)) return null;
    return allGroups(layout).find(g => bodies[g.active].contains(target) || headers.get(g)?.contains(target));
  }
  let {head: headerHeight, gap, inset} = dockMetrics(work);
  const visible = () => (mobile.matches ? (smallTab ? [smallTab] : panelKeys) : allGroups(layout).map((g) => g.active));
  function select(key) {
    if (smallTab && !fixed.includes(key)) smallTab = key;
    if (mobile.matches) {
      if (fixed.includes(key)) return;
    } else {
      const group = owner(key);
      group.active = key;
      const f = floating(group);
      if (f && layout.floats.at(-1) !== f) layout.floats = [...layout.floats.filter((v) => v !== f), f];
      save();
    }
    syncActive();
    place();
    const strip = tabs[key].closest(".ui-tab-strip");
    if (strip && strip.clientWidth < strip.scrollWidth) {
      const tabBox = tabs[key].getBoundingClientRect(), stripBox = strip.getBoundingClientRect();
      if (tabBox.left < stripBox.left)
        strip.scrollLeft += tabBox.left - stripBox.left;
      else if (tabBox.right > stripBox.right)
        strip.scrollLeft += tabBox.right - stripBox.right;
    }
  }
  function syncActive() {
    const showing = new Set(visible());
    for (const key of panelKeys) {
      const on = showing.has(key);
      bodies[key].hidden = mobile.matches && fixed.includes(key) ? false : !on;
      tabs[key].setAttribute("aria-selected", String(on));
      tabs[key].tabIndex = on ? 0 : -1;
    }
  }
  function returnAnchor(group, key) {
    const neighbor = group.tabs.find((other) => other !== key);
    if (neighbor) return {returnTo: neighbor, returnSide: "center"};
    function parent(n) {
      if (!n || n.tabs) return null;
      const first = n.first === group, second = n.second === group;
      if (first || second)
        return {
          returnTo: groups(first ? n.second : n.first)[0].active,
          returnSide: n.axis === "x" ? (first ? "left" : "right") :
              first                  ? "top" :
                                       "bottom",
        };
      return parent(n.first) || parent(n.second);
    }
    return parent(layout.root) || {};
  }
  function toggleFloat(key) {
    if (mobile.matches) return;
    const group = owner(key), f = floating(group);
    if (f) {
      const docked = groups(layout.root);
      const dest = docked.find((g) => g.tabs.includes(f.returnTo)) || docked.at(-1);
      movePanel(
          layout,
          key,
          dest,
          dest && f.returnTo && dest.tabs.includes(f.returnTo) ? f.returnSide || "center" : "center",
      );
    } else {
      const r = regions.find((entry) => entry.node === group)?.r || {x: 0, y: 0, w: 350, h: 420};
      const anchor = returnAnchor(group, key);
      movePanel(
          layout,
          key,
          null,
          "center",
          null,
          fitBox(
              {...r, x: r.x + 26, y: r.y + 28, w: Math.min(450, r.w), h: Math.min(480, r.h)},
              work.clientWidth,
              work.clientHeight,
              ),
      );
      Object.assign(layout.floats.at(-1), anchor);
    }
    commit(key);
  }
  // 패널 탭 오른쪽 클릭: 띄우기·붙이기, 같은 그룹 안에서 나누기, 배치 초기화.
  function menuFor(key) {
    const group = owner(key);
    if (!group || mobile.matches) return [];
    const docked = !floating(group), many = group.tabs.length > 1;
    const split = (side, label, glyph) => ({
      id: "split-" + side,
      label,
      icon: glyph,
      run() {
        movePanel(layout, key, owner(key), side);
        commit(key, side);
      }
    });
    const defaults = [
      {
        id: "float",
        label: docked ? "탭 띄우기" : "탭 붙이기",
        icon: docked ? "panel-float" : "panel-dock",
        run: () => toggleFloat(key)
      },
      {
        id: "split",
        label: "나누기",
        icon: "layout-sheet",
        disabled: !many,
        tip: many ? null : "탭이 하나뿐이에요",
        sub: [
          split("left", "왼쪽으로", "side-l"), split("right", "오른쪽으로", "side-r"), split("top", "위로", "side-t"),
          split("bottom", "아래로", "side-b")
        ]
      },
      null,
      {id: "reset", label: "배치 초기화", icon: "reset", run: () => workspace.reset()},
    ];
    return composeMenu(
        "dock-tab", defaults, {key, title: panels[key].title, floating: !docked, tabs: [...group.tabs], workspace},
        tabMenu);
  }
  function header(group) {
    const bar = el("div", "dock-head"), strip = el("div", "tabs"),
          float = el("button", "dock-float ui-icon-button ui-icon-quiet ui-icon-compact");
    setupTabStrip(strip, "패널 탭", activate, {menu: (tab) => menuFor(tab.dataset.panel)});
    for (const key of group.tabs)
      strip.append(units[key]);
    const name = floating(group) ? "탭 붙이기" : "탭 띄우기";
    float.type = "button";
    float.setAttribute("aria-label", name);
    float.dataset.tip = name;
    float.append(icon(floating(group) ? "panel-dock" : "panel-float"));
    float.onclick = () => toggleFloat(group.active);
    bar.append(strip, float);
    // 묶음 하나(머리글+본문)를 한 장의 카드로 감싸는 테두리. 클릭은 아래로 통과한다.
    const card = el("div", "dock-card");
    layer.append(card);
    cards.set(group, card);
    attachDragHandle(bar, icon("grip"), "그룹 끌기 · 탭을 함께 이동", e => {
      const f = floating(group);
      const source = f ? f.node : group;
      start(e, {kind: "group", source, f, key: group.active});
    });
    layer.append(bar);
    headers.set(group, bar);
    strip.onpointerdown = (e) => {
      const tab = e.target.closest("[role=\"tab\"]");
      if (tab) start(e, {kind: "tab", key: tab.dataset.panel});
    };
    bar.ondblclick = (e) => {
      const tab = e.target.closest("[role=\"tab\"]");
      if (tab) toggleFloat(tab.dataset.panel);
    };
  }
  function build(node) {
    if (!node) return;
    if (node.tabs) {
      header(node);
      return;
    }
    const handle = el("div", "dock-split");
    handle.dataset.axis = node.axis;
    handle.tabIndex = 0;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-label", "패널 크기");
    handle.setAttribute("aria-orientation", node.axis === "x" ? "vertical" : "horizontal");
    handle.onpointerdown = (e) => start(e, {kind: "split", node});
    handle.onkeydown = (e) => {
      const keys = node.axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
      if (!keys.includes(e.key) && e.key !== "Home") return;
      e.preventDefault();
      e.stopPropagation();
      node.ratio =
          e.key === "Home" ? 0.5 : Math.min(0.92, Math.max(0.08, node.ratio + (e.key === keys[0] ? -0.025 : 0.025)));
      place();
      save();
    };
    handle.ondblclick = () => {
      node.ratio = 0.5;
      place();
      save();
    };
    layer.append(handle);
    handles.set(node, {handle});
    build(node.first);
    build(node.second);
  }
  function rebuild() {
    const focus = document.activeElement;
    highlight(null);
    headers.clear();
    handles.clear();
    frames.clear();
    cards.clear();
    layer.replaceChildren();
    work.classList.toggle("docking", !mobile.matches);
    // 본문은 묶음 카드의 아래쪽이 된다(모서리·배경은 dock.css).
    for (const body of Object.values(bodies))
      body.classList.toggle("dock-body", !mobile.matches);
    if (mobile.matches) {
      if (original) original.replaceChildren(...order);
      onNarrow?.(bodies, work);
      for (const body of Object.values(bodies))
        for (const prop of ["left", "top", "width", "height", "z-index"])
          body.style.removeProperty(prop);
    } else {
      onDock?.(bodies, work);
      build(layout.root);
      for (const f of layout.floats) {
        const frame = el("div", "dock-window"), size = el("div", "dock-window-size");
        size.onpointerdown = (e) => start(e, {kind: "size", f});
        layer.append(frame, size);
        frames.set(f, {frame, size});
        build(f.node);
      }
    }
    syncActive();
    place();
    highlight(groupAt(document.activeElement));
    if (focus?.matches("[role=\"tab\"]") && focus.isConnected) focus.focus({preventScroll: true});
  }
  function place() {
    if (mobile.matches) return;
    regions = [];
    function walk(node, r, z) {
      if (!node) return;
      if (node.tabs) {
        regions.push({node, r, z});
        // 도킹 판정은 원래 자리에서 계산하고, 드래그 중인 실제 패널만 포인터를 따라 그린다.
        if (action?.source === node && action.dragBox && !action.f) {
          r = action.dragBox;
          z = 900;
        }
        position(headers.get(node), {...r, h: headerHeight}, z + 2);
        position(cards.get(node), r, z + 3);
        position(
            bodies[node.active],
            {...r, y: r.y + headerHeight, h: Math.max(0, r.h - headerHeight)},
            z + 1,
        );
        return;
      }
      const x = node.axis === "x", dim = x ? "w" : "h", pos = x ? "x" : "y";
      const usable = Math.max(0, r[dim] - gap), min = Math.min(x ? 94 : 56, usable / 2);
      const fit = !x && node.second.tabs && fitted[node.second.active];
      // 화면만 줄어들었을 때 저장한 비율을 덮지 않는다. 형제 패널에 줄 공간도 남겨 둔다.
      const minimum = child => Math.min(
          usable - min,
          Math.max(min, ...(child.tabs ?? []).map(key => panels[key][x ? "minWidth" : "minHeight"] ?? 0)));
      const first = minimum(node.first), second = minimum(node.second);
      const len = fit ? Math.round(Math.max(min, usable - fit - headerHeight)) :
                        Math.round(
                            first + second > usable ? usable * first / (first + second) :
                                                      Math.min(usable - second, Math.max(first, usable * node.ratio)));
      const h = handles.get(node);
      h.r = r;
      position(h.handle, {...r, [pos]: r[pos] + len, [dim]: gap}, z + 3);
      h.handle.setAttribute("aria-valuenow", String(Math.round(node.ratio * 100)));
      walk(node.first, {...r, [dim]: len}, z);
      walk(node.second, {...r, [pos]: r[pos] + len + gap, [dim]: usable - len}, z);
    }
    ({head: headerHeight, gap, inset} = dockMetrics(work));
    walk(
        layout.root, {
          x: inset,
          y: inset,
          w: Math.max(0, work.clientWidth - inset * 2),
          h: Math.max(0, work.clientHeight - inset * 2)
        },
        1);
    layout.floats.forEach((f, i) => {
      const r = fitBox(f.box, work.clientWidth, work.clientHeight), z = 10 + i * 6;
      const {frame, size} = frames.get(f);
      position(frame, r, z);
      position(size, {x: r.x + r.w - 14, y: r.y + r.h - 14, w: 14, h: 14}, z + 4);
      walk(f.node, r, z);
    });
  }
  function commit(key, side = "center") {
    save();
    rebuild();
    activate(key);
    highlight(owner(key));
    if (!mobile.matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const [dx, dy] = directions[side];
      bodies[key].animate(
          [
            {
              opacity: .72,
              clipPath: "inset(" +
                  [dy > 0 ? 8 : 0, dx < 0 ? 8 : 0, dy < 0 ? 8 : 0, dx > 0 ? 8 : 0].map(v => v + "px").join(" ") + ")"
            },
            {opacity: 1, clipPath: "inset(0px)"}
          ],
          {duration: 180, easing: "ease-out"});
      tabs[key].animate([{opacity: .55}, {opacity: 1}], {duration: 150, easing: "ease-out"});
    }
  }
  function target(x, y, excluded = []) {
    const hit = regions.findLast(
        ({node, r}) => !excluded.includes(node) && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h,
    );
    const area = {x: 0, y: 0, w: work.clientWidth, h: work.clientHeight};
    guides.hidden = false;
    let chosen;
    for (const {scope, side, dx, dy, marker} of markers) {
      const outer = scope === "workspace";
      const r = outer ? area : hit?.r;
      marker.hidden = !r ||
          (outer ? !layout.root || excluded.includes(layout.root) :
                   action.kind === "tab" && hit.node.tabs.length === 1 && hit.node.tabs[0] === action.key);
      marker.classList.remove("is-over");
      if (marker.hidden) continue;
      const size = outer ? 32 : Math.min(30, Math.floor((Math.min(r.w, r.h) - 6) / 3));
      if (size < 10) {
        marker.hidden = true;
        continue;
      }
      const cx = r.x + r.w / 2 + dx * (outer ? r.w / 2 - size / 2 - 8 : size + 2);
      const cy = r.y + r.h / 2 + dy * (outer ? r.h / 2 - size / 2 - 8 : size + 2);
      position(marker, {x: cx - size / 2, y: cy - size / 2, w: size, h: size}, outer ? 2 : 1);
      if (chosen || Math.abs(x - cx) > size / 2 || Math.abs(y - cy) > size / 2) continue;
      const box = {...r}, fraction = outer ? 0.25 : 0.5;
      if (dx) {
        box.w *= fraction;
        if (dx > 0) box.x += r.w - box.w;
      }
      if (dy) {
        box.h *= fraction;
        if (dy > 0) box.y += r.h - box.h;
      }
      marker.classList.add("is-over");
      chosen = {node: outer ? workspaceEdge : hit.node, side, r: box};
    }
    if (chosen || !hit) return chosen;
    const {r, node} = hit;
    if (y < r.y + headerHeight) {
      const bar = headers.get(node), pageX = x + work.getBoundingClientRect().left;
      const tab = [...bar.querySelectorAll("[role=\"tab\"]")].find((t) => {
        const b = t.getBoundingClientRect();
        return pageX < b.left + b.width / 2;
      });
      const edge = tab?.getBoundingClientRect().left ??
          bar.querySelector("[role=\"tab\"]:last-of-type")?.getBoundingClientRect().right;
      const marker = Math.min(
          r.x + r.w - 3,
          Math.max(r.x, (edge ?? pageX) - work.getBoundingClientRect().left),
      );
      return {
        node,
        side: "center",
        before: tab?.dataset.panel,
        r: {x: marker, y: r.y + 3, w: 3, h: headerHeight - 6},
      };
    }
    return null;
  }
  function start(e, data) {
    if (e.button !== 0 || action) return;
    action = {
      ...data,
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      box: data.f ? {...data.f.box} : null,
    };
    (e.target.closest("button") || e.currentTarget).setPointerCapture(e.pointerId);
  }
  function drag(e) {
    if (!action || e.pointerId !== action.id) return;
    const a = action, dx = e.clientX - a.startX, dy = e.clientY - a.startY;
    const threshold = a.kind === "tab" || a.kind === "group" ? 9 : 5;
    if (!a.moved && Math.hypot(dx, dy) < threshold) return;
    a.moved = true;
    document.body.classList.add("dock-dragging");
    const bounds = work.getBoundingClientRect(), x = e.clientX - bounds.left, y = e.clientY - bounds.top;
    if (a.kind === "tab" || a.kind === "group") {
      if (a.kind === "group") {
        if (!a.box) {
          const {r} = regions.find((entry) => entry.node === a.source);
          a.box = {...r, w: Math.min(480, r.w), h: Math.min(500, r.h)};
        }
        a.dragBox = fitBox(
            {...a.box, x: a.box.x + dx, y: a.box.y + dy},
            work.clientWidth,
            work.clientHeight,
        );
        if (a.f) a.f.box = a.dragBox;
        place();
      }
      a.x = x;
      a.y = y;
      a.hit = target(x, y, a.kind === "group" ? groups(a.source) : []);
      const r = a.hit?.r ||
          (!layout.root && x >= 0 && y >= 0 && x <= bounds.width && y <= bounds.height ?
               {x: 0, y: 0, w: bounds.width, h: bounds.height} :
               null);
      if (r) {
        preview.dataset.side = a.hit?.side || "center";
        position(preview, r, 999);
        preview.hidden = false;
      } else
        preview.hidden = true;
    } else if (a.kind === "split") {
      // 잡은 지점과 경계 시작의 거리를 유지하고, 배치(place)처럼 틈을 뺀 길이로 비율을 낸다.
      const h = handles.get(a.node), r = h.r, across = a.node.axis === "x";
      a.grab ??= (across ? a.startX - bounds.left : a.startY - bounds.top) -
          parseFloat(h.handle.style[across ? "left" : "top"]);
      const usable = Math.max(1, (across ? r.w : r.h) - gap);
      a.node.ratio = Math.max(0.03, Math.min(0.97, ((across ? x - r.x : y - r.y) - a.grab) / usable));
      place();
    } else {
      a.f.box = fitBox(
          a.kind === "size" ? {...a.box, w: a.box.w + dx, h: a.box.h + dy} :
                              {...a.box, x: a.box.x + dx, y: a.box.y + dy},
          work.clientWidth,
          work.clientHeight,
      );
      place();
    }
  }
  function finish(cancel) {
    const a = action;
    if (!a) return;
    action = null;
    guides.hidden = true;
    preview.hidden = true;
    document.body.classList.remove("dock-dragging");
    if (!a.moved) return;
    suppressClick = true;
    if (cancel) {
      if (a.f && a.box) a.f.box = a.box;
      if (a.kind === "split") a.node.ratio = a.ratio;
      place();
      return;
    }
    if (a.kind === "group") {
      if (a.hit) {
        moveGroup(layout, a.source, a.key, a.hit.node, a.hit.side, a.hit.before);
      } else if (!layout.root && a.f && a.x >= 0 && a.x <= work.clientWidth && a.y >= 0 && a.y <= work.clientHeight) {
        moveGroup(layout, a.source, a.key, null);
      } else if (!a.f) {
        moveGroup(layout, a.source, a.key, null, null, null, a.dragBox);
      } else {
        save();
        return;
      }
      commit(a.key, a.hit?.side);
    } else if (a.kind === "tab") {
      if (a.hit)
        movePanel(layout, a.key, a.hit.node, a.hit.side, a.hit.before);
      else if (!layout.root)
        movePanel(layout, a.key, null);
      else {
        toggleFloat(a.key);
        return;
      }
      commit(a.key, a.hit?.side);
    } else
      save();
  }
  const events = new AbortController();
  const {signal} = events;
  const updateFocus = event => highlight(groupAt(event.target));
  document.addEventListener("pointerdown", updateFocus, {capture: true, signal});
  document.addEventListener("focusin", updateFocus, {capture: true, signal});
  window.addEventListener("blur", () => highlight(null), {signal});
  window.addEventListener("focus", () => highlight(groupAt(document.activeElement)), {signal});
  work.addEventListener("pointerdown", (e) => {
    if (mobile.matches) return;
    if (action?.kind === "split") action.ratio = action.node.ratio;
    const group = groupAt(e.target);
    const f = action?.f || (group && floating(group));
    if (f && layout.floats.at(-1) !== f) {
      layout.floats = [...layout.floats.filter((other) => other !== f), f];
      place();
      save();
    }
  }, {signal});
  document.addEventListener("pointermove", drag, {signal});
  document.addEventListener("pointerup", (e) => {
    if (e.pointerId === action?.id) finish(false);
  }, {signal});
  document.addEventListener("pointercancel", () => finish(true), {signal});
  document.addEventListener(
      "keydown",
      (e) => {
        if (action && e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          finish(true);
        }
      },
      {capture: true, signal},
  );
  work.addEventListener(
      "pointerdown",
      () => { suppressClick = false; },
      {capture: true, signal},
  );
  work.addEventListener(
      "click",
      (e) => {
        if (suppressClick && e.isTrusted) {
          suppressClick = false;
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      {capture: true, signal},
  );
  const observer = new ResizeObserver(place);
  observer.observe(work);
  function syncViewport() {
    if (work.classList.contains("docking") === mobile.matches) {
      finish(true);
      rebuild();
      changed();
    }
  }
  mobile.addEventListener("change", syncViewport, {signal});
  window.addEventListener("resize", syncViewport, {signal});
  rebuild();
  const workspace = {
    select,
    visible,
    syncViewport,
    /** 도킹을 끝내고 작업 영역을 처음 모양으로 돌린다(머리글·경계·미리보기를 걷고 본문 위치를 지우고, 본문 보임을 만들 때대로). */
    dispose() {
      finish(true);
      events.abort();
      observer.disconnect();
      layer.remove();
      preview.remove();
      guides.remove();
      work.classList.remove("docking");
      if (original) original.replaceChildren(...order);
      for (const [key, body] of Object.entries(bodies)) {
        body.hidden = wasHidden[key];
        body.classList.remove("dock-body");
        for (const prop of ["left", "top", "width", "height", "z-index"])
          body.style.removeProperty(prop);
      }
    },
    /** 패널을 내용 높이로 접는다. px를 비우면 저장된 비율로 되돌린다. */
    fit(key, px) {
      if (px)
        fitted[key] = px;
      else
        delete fitted[key];
      place();
    },
    /** 'dock-layout-edit'가 넘긴 배치 문자열로 되돌린다(실행 취소용). */
    restore(serialized) {
      const next = JSON.parse(serialized);
      if (!validLayout(next, panelKeys)) return;
      layout = next;
      save();
      rebuild();
      changed();
    },
    get enabled() {
      return !mobile.matches;
    },
    reset() {
      layout = initialLayout(Math.max(1000, width()), {});
      smallTab = narrow.tab;
      save();
      rebuild();
      activate(resetTab ?? narrow.tab ?? panelKeys[0]);
    },
  };
  return workspace;
}
