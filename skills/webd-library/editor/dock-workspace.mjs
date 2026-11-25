import {
  initialLayout,
  validLayout,
  allGroups,
  groups,
  movePanel,
  moveGroup,
  fitBox,
  workspaceEdge,
} from "./dock-layout.mjs";
import { setupTabStrip } from "./studio-tabs.mjs";
import { attachDragHandle } from "./studio-ui.mjs";
import { icon } from "./icons.mjs";
import { panels, panelKeys } from "./studio-panels.mjs";

const storageKey = "webd-dock-layout-v1";

const headerHeight = 25;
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
export function createDockWorkspace(work, activate, changed) {
  const mobile = matchMedia("(max-width:900px)");
  const original = work.querySelector(".panel-head .tabs");
  const bodies = {},
    tabs = {},
    units = {};
  const order = [...original.children];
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
    tab.setAttribute("aria-controls", bodies[key].id);
    tab.dataset.panel = key;
    tabs[key] = tab;
    units[key] = tab.closest(".review-tab-group") || tab;
    tab.onclick = () => activate(key, true);
  }
  setupTabStrip(original, "편집 도구", activate);
  const legacy = read("webd-editor-layout") || {};
  for (const key of ["tree", "panel"])
    if (legacy[key]) legacy[key] = { ...legacy[key], y: legacy[key].y - work.getBoundingClientRect().top };
  const saved = read(storageKey);
  let layout = validLayout(saved) ? saved : initialLayout(Math.max(work.clientWidth, 1000), legacy);
  const owner = (key) => allGroups(layout).find((g) => g.tabs.includes(key));
  const floating = (g) => layout.floats.find((f) => groups(f.node).includes(g));
  const save = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(layout));
    } catch {}
  };
  let smallTab = "rules",
    regions = [],
    action = null,
    suppressClick = false;
  const layer = el("div", "dock-chrome"),
    preview = el("div", "dock-preview");
  const guides = el("div", "dock-guides");
  guides.hidden = true;
  guides.setAttribute("aria-hidden", "true");
  const directions = {left:[-1,0], right:[1,0], top:[0,-1], bottom:[0,1], center:[0,0]};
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
  const headers = new Map(),
    handles = new Map(),
    frames = new Map();
  const visible = () => (mobile.matches ? [smallTab] : allGroups(layout).map((g) => g.active));
  function select(key) {
    if (key !== "tree" && key !== "canvas") smallTab = key;
    if (mobile.matches) {
      if (key === "tree" || key === "canvas") return;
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
      const tabBox = tabs[key].getBoundingClientRect(),
        stripBox = strip.getBoundingClientRect();
      if (tabBox.left < stripBox.left) strip.scrollLeft += tabBox.left - stripBox.left;
      else if (tabBox.right > stripBox.right) strip.scrollLeft += tabBox.right - stripBox.right;
    }
  }
  function syncActive() {
    const showing = new Set(visible());
    for (const key of panelKeys) {
      const on = showing.has(key);
      bodies[key].hidden = mobile.matches && ["tree", "canvas"].includes(key) ? false : !on;
      tabs[key].setAttribute("aria-selected", String(on));
      tabs[key].tabIndex = on ? 0 : -1;
    }
  }
  function returnAnchor(group, key) {
    const neighbor = group.tabs.find((other) => other !== key);
    if (neighbor) return { returnTo: neighbor, returnSide: "center" };
    function parent(n) {
      if (!n || n.tabs) return null;
      const first = n.first === group,
        second = n.second === group;
      if (first || second)
        return {
          returnTo: groups(first ? n.second : n.first)[0].active,
          returnSide: n.axis === "x" ? (first ? "left" : "right") : first ? "top" : "bottom",
        };
      return parent(n.first) || parent(n.second);
    }
    return parent(layout.root) || {};
  }
  function toggleFloat(key) {
    if (mobile.matches) return;
    const group = owner(key),
      f = floating(group);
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
      const r = regions.find((entry) => entry.node === group)?.r || { x: 0, y: 0, w: 350, h: 420 };
      const anchor = returnAnchor(group, key);
      movePanel(
        layout,
        key,
        null,
        "center",
        null,
        fitBox(
          { ...r, x: r.x + 26, y: r.y + 28, w: Math.min(450, r.w), h: Math.min(480, r.h) },
          work.clientWidth,
          work.clientHeight,
        ),
      );
      Object.assign(layout.floats.at(-1), anchor);
    }
    commit(key);
  }
  function header(group) {
    const bar = el("div", "dock-head"),
      strip = el("div", "tabs"),
      float = el("button", "dock-float ui-icon-button ui-icon-quiet");
    setupTabStrip(strip, "패널 탭", activate);
    for (const key of group.tabs) strip.append(units[key]);
    const name = floating(group) ? "탭 붙이기" : "탭 띄우기";
    float.type = "button";
    float.setAttribute("aria-label", name);
    float.dataset.tip = name;
    float.append(icon(floating(group) ? "panel-dock" : "panel-float"));
    float.onclick = () => toggleFloat(group.active);
    bar.append(strip, float);
    attachDragHandle(bar, icon("grip"), "그룹 끌기 · 탭을 함께 이동", e => {
      const f = floating(group);
      const source = f ? f.node : group;
      start(e, { kind: "group", source, f, key: group.active });
    });
    layer.append(bar);
    headers.set(group, bar);
    strip.onpointerdown = (e) => {
      const tab = e.target.closest('[role="tab"]');
      if (tab) start(e, { kind: "tab", key: tab.dataset.panel });
    };
    bar.ondblclick = (e) => {
      const tab = e.target.closest('[role="tab"]');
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
    handle.onpointerdown = (e) => start(e, { kind: "split", node });
    handle.onkeydown = (e) => {
      const keys = node.axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
      if (!keys.includes(e.key) && e.key !== "Home") return;
      e.preventDefault();
      e.stopPropagation();
      node.ratio =
        e.key === "Home"
          ? 0.5
          : Math.min(0.92, Math.max(0.08, node.ratio + (e.key === keys[0] ? -0.025 : 0.025)));
      place();
      save();
    };
    handle.ondblclick = () => {
      node.ratio = 0.5;
      place();
      save();
    };
    layer.append(handle);
    handles.set(node, { handle });
    build(node.first);
    build(node.second);
  }
  function rebuild() {
    const focus = document.activeElement;
    headers.clear();
    handles.clear();
    frames.clear();
    layer.replaceChildren();
    work.classList.toggle("docking", !mobile.matches);
    if (mobile.matches) {
      original.replaceChildren(...order);
      for (const body of Object.values(bodies))
        for (const prop of ["left", "top", "width", "height", "z-index"]) body.style.removeProperty(prop);
    } else {
      build(layout.root);
      for (const f of layout.floats) {
        const frame = el("div", "dock-window"),
          size = el("div", "dock-window-size");
        size.onpointerdown = (e) => start(e, { kind: "size", f });
        layer.append(frame, size);
        frames.set(f, { frame, size });
        build(f.node);
      }
    }
    syncActive();
    place();
    if (focus?.matches('[role="tab"]') && focus.isConnected) focus.focus({ preventScroll: true });
  }
  function place() {
    if (mobile.matches) return;
    regions = [];
    function walk(node, r, z) {
      if (!node) return;
      if (node.tabs) {
        regions.push({ node, r, z });
        // 도킹 판정은 원래 자리에서 계산하고, 드래그 중인 실제 패널만 포인터를 따라 그린다.
        if (action?.source === node && action.dragBox && !action.f) {
          r = action.dragBox;
          z = 900;
        }
        position(headers.get(node), { ...r, h: headerHeight }, z + 2);
        position(
          bodies[node.active],
          { ...r, y: r.y + headerHeight, h: Math.max(0, r.h - headerHeight) },
          z + 1,
        );
        return;
      }
      const x = node.axis === "x",
        dim = x ? "w" : "h",
        pos = x ? "x" : "y";
      const gap = x ? 5 : 1;
      const usable = Math.max(0, r[dim] - gap),
        min = Math.min(x ? 94 : 56, usable / 2);
      const len = Math.round(Math.min(usable - min, Math.max(min, usable * node.ratio)));
      const h = handles.get(node);
      h.r = r;
      position(h.handle, { ...r, [pos]: r[pos] + len, [dim]: gap }, z + 3);
      h.handle.setAttribute("aria-valuenow", String(Math.round(node.ratio * 100)));
      walk(node.first, { ...r, [dim]: len }, z);
      walk(node.second, { ...r, [pos]: r[pos] + len + gap, [dim]: usable - len }, z);
    }
    walk(layout.root, { x: 0, y: 0, w: work.clientWidth, h: work.clientHeight }, 1);
    layout.floats.forEach((f, i) => {
      const r = fitBox(f.box, work.clientWidth, work.clientHeight),
        z = 10 + i * 6;
      const { frame, size } = frames.get(f);
      position(frame, r, z);
      position(size, { x: r.x + r.w - 14, y: r.y + r.h - 14, w: 14, h: 14 }, z + 4);
      walk(f.node, r, z);
    });
  }
  function commit(key, side = "center") {
    save();
    rebuild();
    activate(key);
    if (!mobile.matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const [dx, dy] = directions[side];
      bodies[key].animate([
        {opacity:.72, clipPath:"inset(" + [dy > 0 ? 8 : 0, dx < 0 ? 8 : 0, dy < 0 ? 8 : 0, dx > 0 ? 8 : 0].map(v => v + "px").join(" ") + ")"},
        {opacity:1, clipPath:"inset(0px)"}
      ], {duration:180, easing:"ease-out"});
      tabs[key].animate([{opacity:.55}, {opacity:1}], {duration:150, easing:"ease-out"});
    }
  }
  function target(x, y, excluded = []) {
    const hit = regions.findLast(
      ({ node, r }) => !excluded.includes(node) && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h,
    );
    const area = {x:0, y:0, w:work.clientWidth, h:work.clientHeight};
    guides.hidden = false;
    let chosen;
    for (const {scope, side, dx, dy, marker} of markers) {
      const outer = scope === "workspace";
      const r = outer ? area : hit?.r;
      marker.hidden = !r || (outer ? !layout.root || excluded.includes(layout.root) :
        action.kind === "tab" && hit.node.tabs.length === 1 && hit.node.tabs[0] === action.key);
      marker.classList.remove("is-over");
      if (marker.hidden) continue;
      const size = outer ? 32 : Math.min(30, Math.floor((Math.min(r.w,r.h) - 6) / 3));
      if (size < 10) { marker.hidden = true; continue; }
      const cx = r.x + r.w / 2 + dx * (outer ? r.w / 2 - size / 2 - 8 : size + 2);
      const cy = r.y + r.h / 2 + dy * (outer ? r.h / 2 - size / 2 - 8 : size + 2);
      position(marker, {x:cx-size/2, y:cy-size/2, w:size, h:size}, outer ? 2 : 1);
      if (chosen || Math.abs(x-cx) > size/2 || Math.abs(y-cy) > size/2) continue;
      const box = {...r}, fraction = outer ? 0.25 : 0.5;
      if (dx) { box.w *= fraction; if (dx > 0) box.x += r.w - box.w; }
      if (dy) { box.h *= fraction; if (dy > 0) box.y += r.h - box.h; }
      marker.classList.add("is-over");
      chosen = {node:outer ? workspaceEdge : hit.node, side, r:box};
    }
    if (chosen || !hit) return chosen;
    const {r,node} = hit;
    if (y < r.y + headerHeight) {
      const bar = headers.get(node),
        pageX = x + work.getBoundingClientRect().left;
      const tab = [...bar.querySelectorAll('[role="tab"]')].find((t) => {
        const b = t.getBoundingClientRect();
        return pageX < b.left + b.width / 2;
      });
      const edge =
        tab?.getBoundingClientRect().left ??
        bar.querySelector('[role="tab"]:last-of-type')?.getBoundingClientRect().right;
      const marker = Math.min(
        r.x + r.w - 3,
        Math.max(r.x, (edge ?? pageX) - work.getBoundingClientRect().left),
      );
      return {
        node,
        side: "center",
        before: tab?.dataset.panel,
        r: { x: marker, y: r.y + 3, w: 3, h: headerHeight - 6 },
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
      box: data.f ? { ...data.f.box } : null,
    };
    (e.target.closest("button") || e.currentTarget).setPointerCapture(e.pointerId);
  }
  function drag(e) {
    if (!action || e.pointerId !== action.id) return;
    const a = action,
      dx = e.clientX - a.startX,
      dy = e.clientY - a.startY;
    const threshold = a.kind === "tab" || a.kind === "group" ? 9 : 5;
    if (!a.moved && Math.hypot(dx, dy) < threshold) return;
    a.moved = true;
    document.body.classList.add("dock-dragging");
    const bounds = work.getBoundingClientRect(),
      x = e.clientX - bounds.left,
      y = e.clientY - bounds.top;
    if (a.kind === "tab" || a.kind === "group") {
      if (a.kind === "group") {
        if (!a.box) {
          const { r } = regions.find((entry) => entry.node === a.source);
          a.box = { ...r, w: Math.min(480, r.w), h: Math.min(500, r.h) };
        }
        a.dragBox = fitBox(
          { ...a.box, x: a.box.x + dx, y: a.box.y + dy },
          work.clientWidth,
          work.clientHeight,
        );
        if (a.f) a.f.box = a.dragBox;
        place();
      }
      a.x = x;
      a.y = y;
      a.hit = target(x, y, a.kind === "group" ? groups(a.source) : []);
      const r =
        a.hit?.r ||
        (!layout.root && x >= 0 && y >= 0 && x <= bounds.width && y <= bounds.height
          ? { x: 0, y: 0, w: bounds.width, h: bounds.height }
          : null);
      if (r) {
        preview.dataset.side = a.hit?.side || "center";
        position(preview, r, 999);
        preview.hidden = false;
      } else preview.hidden = true;
    } else if (a.kind === "split") {
      const r = handles.get(a.node).r;
      a.node.ratio = Math.max(0.03, Math.min(0.97, a.node.axis === "x" ? (x - r.x) / r.w : (y - r.y) / r.h));
      place();
    } else {
      a.f.box = fitBox(
        a.kind === "size"
          ? { ...a.box, w: a.box.w + dx, h: a.box.h + dy }
          : { ...a.box, x: a.box.x + dx, y: a.box.y + dy },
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
      } else if (
        !layout.root &&
        a.f &&
        a.x >= 0 &&
        a.x <= work.clientWidth &&
        a.y >= 0 &&
        a.y <= work.clientHeight
      ) {
        moveGroup(layout, a.source, a.key, null);
      } else if (!a.f) {
        moveGroup(layout, a.source, a.key, null, null, null, a.dragBox);
      } else {
        save();
        return;
      }
      commit(a.key, a.hit?.side);
    } else if (a.kind === "tab") {
      if (a.hit) movePanel(layout, a.key, a.hit.node, a.hit.side, a.hit.before);
      else if (!layout.root) movePanel(layout, a.key, null);
      else {
        toggleFloat(a.key);
        return;
      }
      commit(a.key, a.hit?.side);
    } else save();
  }
  work.addEventListener("pointerdown", (e) => {
    if (mobile.matches) return;
    if (action?.kind === "split") action.ratio = action.node.ratio;
    const group = allGroups(layout).find(
      (g) => bodies[g.active].contains(e.target) || headers.get(g)?.contains(e.target),
    );
    const f = action?.f || (group && floating(group));
    if (f && layout.floats.at(-1) !== f) {
      layout.floats = [...layout.floats.filter((other) => other !== f), f];
      place();
      save();
    }
  });
  document.addEventListener("pointermove", drag);
  document.addEventListener("pointerup", (e) => {
    if (e.pointerId === action?.id) finish(false);
  });
  document.addEventListener("pointercancel", () => finish(true));
  document.addEventListener(
    "keydown",
    (e) => {
      if (action && e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(true);
      }
    },
    true,
  );
  work.addEventListener(
    "pointerdown",
    () => {
      suppressClick = false;
    },
    true,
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
    true,
  );
  new ResizeObserver(place).observe(work);
  function syncViewport() {
    if (work.classList.contains("docking") === mobile.matches) {
      finish(true);
      rebuild();
      changed();
    }
  }
  mobile.addEventListener("change", syncViewport);
  window.addEventListener("resize", syncViewport);
  rebuild();
  return {
    select,
    visible,
    syncViewport,
    reset() {
      layout = initialLayout(Math.max(1000, work.clientWidth));
      smallTab = "rules";
      save();
      rebuild();
      activate("rules");
    },
  };
}
