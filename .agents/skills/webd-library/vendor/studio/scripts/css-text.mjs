// css-text.mjs — CSS 값 문자열 도우미. 디자인 규칙 검사·명도 대비·html2tscn이 같이 쓴다.
// (html2tscn/measure.js는 브라우저 페이지에 넣어 돌리는 파일이라 import하지 못해 따로 둔다.)

/** 괄호 밖의 쉼표로 나눈다. 조각은 앞뒤 공백을 지우고, 비어 있는 마지막 조각은 버린다. */
export function splitTop(s) {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else
      cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
