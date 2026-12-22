function iconFor(node) {
  const tag = node?.localName || "body";
  if (tag === "body") return "layout-template";
  if (tag === "button") return "mouse-pointer-2";
  if (tag === "a") return "link";
  if (tag === "img" || tag === "picture" || tag === "canvas" || tag === "video") return "image";
  if (tag === "input" || tag === "textarea" || tag === "select") return "text-cursor-input";
  if (tag === "label") return "tag";
  if (tag === "svg") return "shapes";
  if (["ul", "ol", "li", "dl", "dt", "dd"].includes(tag)) return "list";
  if (["table", "thead", "tbody", "tr", "td", "th"].includes(tag)) return "table";
  if (/^h[1-6]$/.test(tag)) return "heading";
  if (tag === "p") return "align-left";
  if (tag === "form") return "form-input";
  if (tag === "span" || tag === "strong" || tag === "em" || tag === "small") return "type";
  return "square";
}

export function elementIcon(node) {
  const icon = document.createElement("span");
  icon.className = "tree-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.style.maskImage = `url(${new URL(`./icon-${iconFor(node)}.svg`, import.meta.url)})`;
  return icon;
}

export function elementMenuHeading({target, label, reason, isBody, hasClipboard, el, uiIcon}) {
  const heading =
      el("div", {class: "ctx-heading"}, elementIcon(target), el("strong", {text: target ? label(target) : "body"}));
  const warnings = [];
  if (reason) warnings.push(reason);
  if (isBody) warnings.push("본문 루트는 이름 변경·이동·삭제할 수 없어요.");
  if (!hasClipboard) warnings.push("붙여넣을 요소가 없어요.");
  if (warnings.length)
    heading.append(
        el("button", {
          type: "button",
          class: "ctx-warning",
          "aria-label": warnings.join(" "),
          "data-tip": ["작업 제한", ...warnings].join("\n")
        },
           uiIcon("warn")));
  return heading;
}
