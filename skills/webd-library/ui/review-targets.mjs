// 원문의 시작 태그만 순회한다. 스크립트·스타일·주석 안의 예시 태그는 대상에서 제외한다.
export function targets(html) {
  const tokens = /<!--[\s\S]*?-->|<(\/?)([a-z][\w:-]*)(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  const items = [], counts = new Map();
  let body = !/<body[\s>]/i.test(html), match;
  while ((match = tokens.exec(html))) {
    if (!match[2]) continue;
    const tag = match[2].toLowerCase();
    if (tag === "body") body = !match[1];
    if (match[1]) continue;
    if (body) {
      const index = (counts.get(tag) || 0) + 1;
      counts.set(tag, index);
      const attrs = match[0].slice(1 + tag.length, -1);
      let anchor;
      for (const attr of attrs.matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        if (attr[1].toLowerCase() === "data-webd-anchor") {
          anchor = attr[2] ?? attr[3] ?? attr[4];
          break;
        }
      }
      items.push({target: tag + ":" + index, tag, anchor, offset: match.index + 1 + tag.length});
    }
    if (["script", "style", "textarea", "title"].includes(tag)) {
      const end = new RegExp("</" + tag + "\\s*>", "ig");
      end.lastIndex = tokens.lastIndex;
      tokens.lastIndex = end.exec(html) ? end.lastIndex : html.length;
    }
  }
  return items;
}

export function markTargets(html, attribute, prefix = "") {
  let previous = 0;
  const parts = [];
  for (const element of targets(html)) {
    parts.push(html.slice(previous, element.offset), " " + attribute + "=\"" + prefix + element.target + "\"");
    previous = element.offset;
  }
  return parts.join("") + html.slice(previous);
}
