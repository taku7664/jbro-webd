// file-ops.mjs — 새 파일 이름 고르기(jbro-studio scripts/file-ops.mjs에서 WebD가 쓰는 부분만 가져옴).
import {existsSync} from "node:fs";
import {join, resolve} from "node:path";

const fail = (message, code) => Object.assign(new Error(message), {code});
const BAD_NAME = /[<>:"/\\|?*\x00-\x1f]|^\.+$|[. ]$/;
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;

/** 파일 이름 하나(폴더 없이)를 검사한다. 반환: 앞뒤 공백을 뗀 이름 */
export function checkFileName(raw) {
  const name = String(raw ?? "").trim();
  if (!name || name.length > 120 || BAD_NAME.test(name) || RESERVED.test(name))
    throw fail(`파일 이름으로 쓸 수 없습니다: ${name || "(빈 이름)"}`, 1);
  return name;
}

/** 폴더 안에서 겹치지 않는 이름: <이름><확장자>, 있으면 <이름> 2<확장자>, <이름> 3<확장자>…
 *  taken: 아직 디스크에 없지만 쓰기로 한 경로(만드는 중인 파일). 대소문자를 가리지 않고 피한다. */
export function freeName(dir, stem, extension, taken = []) {
  const reserved = new Set(taken.map(path => resolve(path).toLowerCase()));
  for (let n = 1; n < 10000; n++) {
    const path = join(dir, `${stem}${n === 1 ? "" : ` ${n}`}${extension}`);
    if (!existsSync(path) && !reserved.has(path.toLowerCase())) return path;
  }
  throw fail(`빈 이름을 찾지 못했습니다: ${join(dir, stem + extension)}`, 2);
}
