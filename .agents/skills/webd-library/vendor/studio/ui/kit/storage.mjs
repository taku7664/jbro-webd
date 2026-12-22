// 브라우저 저장소(localStorage·sessionStorage)에 화면 설정과 임시 사본을 읽고 쓴다.
// 저장소를 쓸 수 없는 환경(사생활 모드, 용량 초과, 깨진 값)에서는 던지지 않고 기본값·false를 돌려준다.

const storageArea = session => {
  try {
    return session ? globalThis.sessionStorage : globalThis.localStorage;
  } catch {
    return null;  // 저장소 접근 자체가 막힌 환경(예: 쿠키 차단)
  }
};

/**
 * 저장한 값을 읽는다. 없거나 읽지 못하거나 check를 통과하지 못하면 fallback.
 * @template T
 * @param {string} key
 * @param {T} [fallback] 값이 없을 때 돌려줄 값
 * @param {{session?: boolean, text?: boolean, check?: (value: any) => boolean}} [options]
 *   session: 탭이 닫히면 사라지는 sessionStorage. text: JSON으로 풀지 않고 글자 그대로.
 * @returns {T|any}
 */
export function readStored(key, fallback = null, {session = false, text = false, check = null} = {}) {
  let raw = null;
  try {
    raw = storageArea(session)?.getItem(key) ?? null;
  } catch {
    return fallback;  // 저장소가 읽기를 거절함
  }
  if (raw === null) return fallback;
  let value = raw;
  if (!text) {
    try {
      value = JSON.parse(raw);
    } catch {
      return fallback;  // 예전 형식이나 깨진 값
    }
  }
  return check && !check(value) ? fallback : value;
}

/**
 * 값을 저장한다. value가 null·undefined면 지운다.
 * @param {string} key
 * @param {any} value
 * @param {{session?: boolean, text?: boolean}} [options] text: JSON으로 묶지 않고 String(value)로 저장
 * @returns {boolean} 저장(지우기)했으면 true, 저장소가 거절했으면 false
 */
export function writeStored(key, value, {session = false, text = false} = {}) {
  const store = storageArea(session);
  if (!store) return false;
  try {
    if (value === null || value === undefined)
      store.removeItem(key);
    else
      store.setItem(key, text ? String(value) : JSON.stringify(value));
    return true;
  } catch {
    return false;  // 용량 초과·쓰기 금지
  }
}
