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

  function preview(html, title, anchor, target) {
    const frame = ui.named(ui.node("iframe"), "review-frame");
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
    return ui.modal({ name: "review-preview", title, wide: true, content: frame, choices: [["cancel", "편집기로 돌아가기"]] });
  }
  return {
    call, preview, matching, selectedTarget,
    selectionLabel(group = false) {
      const nodes = group && ctx.selectedElements?.();
      if (nodes?.length > 1) return nodes.length + "개 요소 · " + nodes.map(ctx.label).join(", ");
      const el = ctx.selected(); return el?.isConnected ? ctx.label(el) : ""; },
    reveal(el, others = []) { ctx.select(el); for (const node of others) ctx.select(node, false, {ctrlKey:true}); el.scrollIntoView({ block: "nearest" }); },
  };
}
