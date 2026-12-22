import {segments} from "/kit/studio-controls.mjs";
import {bindComparisonSplit} from "./comparison-split.mjs";
import {markTargets} from "./review-targets.mjs";

export function createHtmlReview(ctx, ui) {
  async function call(group, action, data = {}) {
    const r = await ctx.api("/" + group, {method: "POST", body: JSON.stringify({...data, action})});
    const result = await r.json();
    if (!r.ok) throw new Error(result.error || "작업 실패 (" + r.status + ")");
    return result;
  }
  function matching(thread, visibleHash) {
    const doc = ctx.document();
    if (!doc || thread.scope === "document") return null;
    const items = doc.querySelectorAll("[data-webd-anchor=\"" + CSS.escape(thread.anchor) + "\"]");
    if (items.length === 1) return items[0];
    return items.length === 0 && visibleHash === ctx.hash() ? ctx.resolveOrigin(thread.target) : null;
  }
  async function selectedTarget(group = false, pinned = null) {
    const el = pinned ? pinned[0] : ctx.selected();
    if (!el?.isConnected) throw new Error("대상 요소를 선택하세요.");
    const nodes = pinned || (group && ctx.selectedElements ? ctx.selectedElements() : [el]);
    const map = await call("comments", "targets", {map: true});
    if (nodes.some(node => !node.isConnected || node.ownerDocument !== ctx.document()))
      throw new Error("작성 대상을 다시 선택해 주세요.");
    if (!pinned && el !== ctx.selected()) throw new Error("선택이 바뀌었어요. 현재 요소를 확인하세요.");
    if (map.hash !== ctx.hash()) throw new Error("원본이 바뀌었어요. 현재 버전을 확인하세요.");
    const current = group && ctx.selectedElements ? ctx.selectedElements() : [ctx.selected()];
    if (!pinned && (nodes.length !== current.length || nodes.some((node, i) => node !== current[i])))
      throw new Error("선택이 바뀌었어요.");
    const parsed = new DOMParser().parseFromString(map.mappingHtml, "text/html");
    function locate(el) {
      const existing = el.getAttribute("data-webd-anchor");
      let target = existing && map.targets.find(t => t.anchor === existing)?.target;
      const origin = ctx.origin(el);
      if (!target && origin && ctx.resolveOrigin(origin) === el) target = origin;
      if (!target) {
        if (ctx.structureChanged()) throw new Error("새로 배치한 요소는 구조를 저장한 뒤 코멘트를 남길 수 있어요.");

        let element = parsed.documentElement;
        for (const index of ctx.pathOf(el))
          element = element?.children[index];
        if (element?.tagName !== el.tagName || element?.id !== el.id || element?.textContent !== el.textContent) {
          throw new Error("실행 중 바뀐 요소의 원본 위치를 확인할 수 없어요.");
        }
        target = element.getAttribute("data-webd-target-index");
      }
      if (!target) throw new Error("선택한 요소의 원본 위치를 확인할 수 없어요.");
      return {target, label: ctx.label(el)};
    }
    const primary = locate(el);
    const additionalTargets = nodes.filter(node => node !== el).map(locate);
    return {...primary, baseHash: map.hash, ...(additionalTargets.length ? {additionalTargets} : {})};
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
      for (const input of doc.querySelectorAll("input,textarea,select,button,[contenteditable]"))
        input.inert = true;
      const find = (attr, value) => value && doc.querySelector("[" + attr + "=\"" + CSS.escape(value) + "\"]");
      const element = find("data-webd-anchor", anchor) || find("data-webd-target-index", target);
      if (element) {
        element.style.outline = "3px solid " + color;
        element.scrollIntoView({block: "nearest"});
      }
    };
    const snapshot =
        new DOMParser().parseFromString(target ? markTargets(html, "data-webd-target-index") : html, "text/html");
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
    return ui.modal({
      name: "review-preview",
      title,
      wide: true,
      content: frame,
      choices: [["cancel", "편집기로 돌아가기"], ...(restore ? [["restore", "이 버전 복원", true]] : [])]
    });
  }
  function compare(reply, thread) {
    const anchor = reply.anchor || thread.originalAnchor || thread.anchor;
    const before = snapshotFrame(reply.before, anchor, reply.beforeTarget);
    const after = snapshotFrame(reply.after, anchor, null, "review-after-frame");
    before.title = "변경 전";
    after.title = "변경 후";
    const content = ui.node("div", "", "review-comparison");
    const bar = ui.node("div", "", "comparison-bar");
    const viewport = ui.node("div", "", "comparison-viewport");
    const tabs =
        segments("비교 방식", [["before", "변경 전"], ["split", "분할"], ["after", "변경 후"]], "split", choose);
    tabs.classList.add("comparison-switch");
    const range = ui.node("input");
    range.type = "range";
    range.min = "0";
    range.max = "100";
    range.value = "50";
    range.setAttribute("aria-label", "변경 전 표시 비율");
    const line = ui.node("div", "", "comparison-line");
    const legends = ui.node("div", "", "comparison-legends");
    legends.append(ui.node("span", "변경 전"), ui.node("span", "변경 후"));
    bindComparisonSplit(viewport, range, line, "변경 전");
    let mode = "after";
    function align(source, dest) {
      const from = source.contentDocument, to = dest.contentDocument;
      if (!from?.body || !to?.body) return;
      dest.contentWindow.scrollTo(source.contentWindow.scrollX, source.contentWindow.scrollY);
      const destNodes = to.body.querySelectorAll("*");
      from.body.querySelectorAll("*").forEach((node, i) => {
        const other = destNodes[i];
        if (other?.localName === node.localName &&
            (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth)) {
          other.scrollTop = node.scrollTop;
          other.scrollLeft = node.scrollLeft;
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
      before.inert = mode === "after";
      after.inert = mode === "before";
    }
    bar.append(tabs, range);
    viewport.append(after, before, legends, line);
    content.append(bar, viewport);
    choose("split");
    return ui.modal(
        {name: "review-preview", title: "변경 전후 비교", wide: true, content, choices: [["cancel", "닫기"]]});
  }
  return {
    call,
    preview,
    compare,
    matching,
    selectedTarget,
    selectionNodes() {
      const primary = ctx.selected();
      return primary ? [primary, ...(ctx.selectedElements?.() || []).filter(n => n !== primary)] : [];
    },
    elementName: ctx.label,
    documentNode: () => ctx.document()?.documentElement || null,
    selectionLabel(group = false) {
      const nodes = group && ctx.selectedElements?.();
      if (nodes?.length > 1) return nodes.length + "개 요소 · " + nodes.map(ctx.label).join(", ");
      const el = ctx.selected();
      return el?.isConnected ? ctx.label(el) : "";
    },
    reveal(el, others = []) {
      ctx.setSelection([...new Set(others.filter(node => node !== el)), el]);
      el.scrollIntoView({block: "nearest"});
    },
  };
}
