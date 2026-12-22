export function localIso(d = new Date()) {
  const pad = (n) => String(Math.abs(n)).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${
             pad(d.getSeconds())}` +
      `${sign}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
}

/** 서버 목록은 시각만, 검토 패널은 같은 초에 저장한 사본의 번호도 표시한다.
 * @param {string} file @param {boolean} [numbered] @returns {string}
 */
export function historyTime(file, numbered = false) {
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})(.*)$/.exec(file);
  if (!parts) return numbered ? file : file.replace(/\.html$/i, "");
  const time = parts[1] + " " + parts.slice(2, 5).join(":");
  if (!numbered) return time;
  const suffix = /^[+-]?\d{4}(?:-(\d+))?\.html$/.exec(parts[5]);
  if (!suffix) return file;
  return suffix[1] ? time + " · " + suffix[1] : time;
}
