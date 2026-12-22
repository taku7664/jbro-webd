// body·html에 건 배경 그림 찾기(저장할 때 경고용).
// 엔진 내보내기(Godot·씬)는 화면을 채운 요소를 뿌리로 재므로 body·html의 배경 그림은 넘어가지 않는다.
// 장식은 화면을 감싼 요소에 두라고 알린다. 저장은 막지 않는다.
// 브라우저 없이 원문 CSS만 훑는다: 실제로 그려지는지는 엔진 측정(jbro-studio tools/html2tscn/measure.js)이 다시 확인한다.

const PAGE_SEL = /^(?:html|body|:root)(?:[.#[:][^\s>+~]*)?$/i;
const IMAGE_DECL = /(?:^|;)\s*background(?:-image)?\s*:[^;]*(?:url\(|gradient\()/i;

/** 주석·data URL을 걷어 내 규칙을 찾기 쉽게 한다(data URL 안의 {}·; 때문) */
function strip(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\(\s*(["']?)data:[^)]*?\1\s*\)/gi, "url(data)");
}

/** 가장 바깥 규칙의 선택자에서 body·html을 찾는다(@media 안도 본다) */
function pageRules(css) {
  const hits = [];
  const walk = (text) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf("{", i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < text.length && depth) {
        if (text[j] === "{")
          depth++;
        else if (text[j] === "}")
          depth--;
        j++;
      }
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith("@")) {
        if (/^@(media|supports|layer|container)\b/i.test(head)) walk(body);
      } else {
        const sels = head.split(",").map((s) => s.trim()).filter((s) => PAGE_SEL.test(s));
        if (sels.length && IMAGE_DECL.test(body)) hits.push(...sels);
      }
      i = j;
    }
  };
  walk(css);
  return hits;
}

/**
 * @param {string} html
 * @returns {string[]} 경고 문장(없으면 빈 배열)
 */
export function bodyDecorWarnings(html) {
  const found = new Set();
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi))
    for (const s of pageRules(strip(m[1])))
      found.add(s.split(/[.#[:]/)[0].toLowerCase() || s);
  for (const m of html.matchAll(/<(html|body)\b[^>]*\bstyle\s*=\s*(["'])([\s\S]*?)\2/gi))
    if (IMAGE_DECL.test(";" + strip(m[3]))) found.add(m[1].toLowerCase());
  if (!found.size) return [];
  return [`${[...found].join("·")} 배경 그림은 엔진(Godot)으로 넘어가지 않습니다. 화면을 감싼 요소로 옮기세요.`];
}
