import { markTargets } from "./review-targets.mjs";

export function createHtmlReview(ctx, ui) {
  async function call(group, action, data = {}) {
    const r = await ctx.api("/"+group, { method:"POST", body:JSON.stringify({ ...data, action }) });
    const result = await r.json();
    if (!r.ok) throw new Error(result.error || "작업 실패 (" + r.status + ")");
    return result;
  }
  function matching(thread, visibleHash) {
    const doc = ctx.document();
    if (!doc) return null;
    const items = doc.querySelectorAll('[data-webd-anchor="' + CSS.escape(thread.anchor) + '"]');
    if (items.length === 1) return items[0];
    return items.length === 0 && visibleHash === ctx.hash() ? ctx.resolveOrigin(thread.target) : null;
  }
  async function selectedTarget(group = false) {
    const el = ctx.selected();
    if (!el?.isConnected) throw new Error("대상 요소를 선택하세요.");
    const nodes = group && ctx.selectedElements ? ctx.selectedElements() : [el];
    const map = await call("comments","targets",{map:true});
    if (!el.isConnected || el !== ctx.selected()) throw new Error("선택이 바뀌었습니다. 현재 요소를 확인하세요.");
    if (map.hash !== ctx.hash()) throw new Error("원본이 바뀌었습니다. 현재 버전을 확인하세요.");
    const current = group && ctx.selectedElements ? ctx.selectedElements() : [ctx.selected()];
    if (nodes.length !== current.length || nodes.some((node, i) => node !== current[i])) throw new Error("선택이 바뀌었습니다.");
    const parsed = new DOMParser().parseFromString(map.mappingHtml, "text/html");
    function locate(el) {
      const existing = el.getAttribute("data-webd-anchor");
      let target = existing && map.targets.find(t=>t.anchor===existing)?.target;
      const origin = ctx.origin(el);
      if (!target && origin && ctx.resolveOrigin(origin) === el) target = origin;
      if (!target) {
        if (ctx.structureChanged()) throw new Error("새로 배치한 요소는 구조를 저장한 뒤 코멘트를 남길 수 있습니다.");

        let element = parsed.documentElement;
        for (const index of ctx.pathOf(el)) element = element?.children[index];
        if (element?.tagName !== el.tagName || element?.id !== el.id || element?.textContent !== el.textContent) {
          throw new Error("실행 중 바뀐 요소의 원본 위치를 확인할 수 없습니다.");
        }
        target = element.getAttribute("data-webd-target-index");
      }
      if (!target) throw new Error("선택한 요소의 원본 위치를 확인할 수 없습니다.");
      return { target, label: ctx.label(el) };
    }
    const primary = locate(el);
    const additionalTargets = nodes.filter(node => node !== el).map(locate);
    return {...primary, baseHash:map.hash, ...(additionalTargets.length ? {additionalTargets} : {})};
  }

  function snapshotFrame(html, anchor, target, id = "review-frame") {
    const frame = ui.named(ui.node("iframe"), id);
    frame.title = "저장된 HTML 미리보기";
    frame.setAttribute("sandbox", "allow-same-origin");
    const color = ctx.highlightColor();
    frame.onload = () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      doc.addEventListener("click", event => event.preventDefault(), true);
      for (const input of doc.querySelectorAll("input,textarea,select,button,[contenteditable]")) input.inert = true;
      const find = (attr, value) => value && doc.querySelector("[" + attr + '="' + CSS.escape(value) + '"]');
      const element = find("data-webd-anchor", anchor) || find("data-webd-target-index", target);
      if (element) {
        element.style.outline = "3px solid " + color;
        element.scrollIntoView({ block: "nearest" });
      }
    };
    const snapshot = new DOMParser().parseFromString(target ? markTargets(html, "data-webd-target-index") : html, "text/html");
    if (!snapshot.querySelector("base[href]")) {
      const base = snapshot.createElement("base");
      base.href = ctx.baseUrl();
      snapshot.head.prepend(base);
    }
    frame.srcdoc = (snapshot.doctype ? "<!doctype html>" : "") + snapshot.documentElement.outerHTML;
    return frame;
  }
  function preview(html, title, anchor, target, restore) {
    const frame = snapshotFrame(html, anchor, target);
    return ui.modal({ name: "review-preview", title, wide: true, content: frame, choices: [["cancel", "편집기로 돌아가기"], ...(restore ? [["restore","이 버전 복원",true]] : [])] });
  }
  function compare(reply, thread) {
    const anchor = reply.anchor || thread.originalAnchor || thread.anchor;
    const before = snapshotFrame(reply.before, anchor, reply.beforeTarget);
    const after = snapshotFrame(reply.after, anchor, null, "review-after-frame");
    before.title = "변경 전"; after.title = "변경 후";
    const content = ui.node("div", "", "review-comparison");
    const bar = ui.node("div", "", "comparison-bar");
    const viewport = ui.node("div", "", "comparison-viewport");
    const tabs = ui.node("div", "", "comparison-switch");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "비교 방식");
    const range = ui.node("input");
    range.type = "range"; range.min = "0"; range.max = "100"; range.value = "50";
    range.setAttribute("aria-label", "변경 전 표시 비율");
    const line = ui.node("div", "", "comparison-line");
    const legends = ui.node("div", "", "comparison-legends");
    legends.append(ui.node("span", "변경 전"), ui.node("span", "변경 후"));
    function split() {
      viewport.style.setProperty("--split", range.value + "%");
      range.setAttribute("aria-valuetext", "왼쪽 변경 전 " + range.value + "%");
    }
    range.oninput = split;
    function drag(event) {
      const box = viewport.getBoundingClientRect();
      range.value = String(Math.round(100 * (event.clientX - box.left) / box.width));
      split();
    }
    line.onpointerdown = event => {
      if (event.button !== 0) return;
      line.setPointerCapture(event.pointerId);
      drag(event);
    };
    line.onpointermove = event => { if (line.hasPointerCapture(event.pointerId)) drag(event); };
    split();
    let mode = "after";
    function align(source, dest) {
      const from = source.contentDocument, to = dest.contentDocument;
      if (!from?.body || !to?.body) return;
      dest.contentWindow.scrollTo(source.contentWindow.scrollX, source.contentWindow.scrollY);
      const destNodes = to.body.querySelectorAll("*");
      from.body.querySelectorAll("*").forEach((node, i) => {
        const other = destNodes[i];
        if (other?.localName === node.localName && (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth)) {
          other.scrollTop = node.scrollTop; other.scrollLeft = node.scrollLeft;
        }
      });
    }
    // 겹쳐 보기에서는 양쪽 프레임이 같은 위치에서 스크롤한다.
    for (const [source, dest] of [[before, after], [after, before]]) {
      source.addEventListener("load", () => {
        if (mode === "split") align(before, after);
        source.contentDocument.addEventListener("scroll", () => {
          if (mode === "split" && source.matches(":hover, :focus-within")) align(source, dest);
        }, true);
      });
    }
    function choose(next) {
      const source = mode === "after" ? after : before;
      align(source, source === before ? after : before);
      mode = next;
      viewport.dataset.mode = mode;
      range.hidden = line.hidden = legends.hidden = mode !== "split";
      before.inert = mode === "after"; after.inert = mode === "before";
      for (const button of tabs.children) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    }
    for (const [key, label] of [["before","변경 전"],["split","겹쳐 보기"],["after","변경 후"]]) {
      const button = ui.button(label, () => choose(key));
      button.dataset.mode = key;
      tabs.append(button);
    }
    bar.append(tabs, range);
    viewport.append(after, before, legends, line);
    content.append(bar, viewport);
    choose("split");
    return ui.modal({name:"review-preview", title:"변경 전후 비교", wide:true, content,
      choices:[["cancel","닫기"]]});
  }
  return {
    call, preview, compare, matching, selectedTarget,
    selectionLabel(group = false) {
      const nodes = group && ctx.selectedElements?.();
      if (nodes?.length > 1) return nodes.length + "개 요소 · " + nodes.map(ctx.label).join(", ");
      const el = ctx.selected(); return el?.isConnected ? ctx.label(el) : ""; },
    reveal(el, others = []) { ctx.select(el); for (const node of others) ctx.select(node, false, {ctrlKey:true}); el.scrollIntoView({ block: "nearest" }); },
  };
}
