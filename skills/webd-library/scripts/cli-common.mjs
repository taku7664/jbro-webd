function usage(msg) {
  const e = new Error(msg);
  e.code = 1;
  return e;
}

function fmtDate(iso) {
  return iso.slice(0, 16).replace("T", " ");
}
/** 터미널 표시 폭 기준으로 채운다. 한글·전각 문자는 2칸. */
function padWide(s, width) {
  const w = [...s].reduce((n, ch) => n + (/[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1), 0);
  return s + " ".repeat(Math.max(1, width - w));
}

/** --json이면 data를, 아니면 text()로 사람이 읽을 글을 쓴다. */
function out(o, data, text) {
  if (o.json)
    console.log(JSON.stringify(data, null, 2));
  else
    text();
}

export {usage, fmtDate, padWide, out};
