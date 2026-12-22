// 저장 안 한 편집: 저장 상태 글자(.ui-save-state), 창을 닫을 때 경고, 버릴지 묻기.
import {confirmDialog} from "./feedback.mjs";

/**
 * @typedef {{dirty?: boolean, saving?: boolean, count?: number, empty?: boolean, text?: string}} SaveState
 *   dirty: 저장 안 한 편집이 있음. saving: 저장 중. count: 저장한 뒤 바뀐 수(0이면 숫자를 쓰지 않음).
 *   empty: 열린 문서가 없음(글자를 비움). text: 정해진 문구 대신 쓸 글자(dirty·saving 표시는 그대로).
 */

/**
 * 저장 상태 문구. 저장 중 > 저장 안 됨 > 빈 문서 > 저장됨 순서로 고른다.
 * @param {SaveState} state
 * @returns {string}
 */
export function saveStateText({dirty = false, saving = false, count = 0, empty = false, text = ""} = {}) {
  if (text) return text;
  if (saving) return "저장 중…";
  if (dirty) return count > 0 ? `저장 안 됨 · 변경 ${count}개` : "저장 안 됨";
  return empty ? "" : "저장됨";
}

/**
 * 저장 상태 글자. 메뉴 바 줄의 .ui-doc-tools에 둔다. 처음 update를 부를 때까지 자리의 글자를 그대로 둔다.
 * @param {HTMLElement} [element] 이미 화면에 있는 자리(없으면 새 span)
 * @returns {{element: HTMLElement, update: (state: SaveState) => void}}
 */
export function saveStatus(element = document.createElement("span")) {
  element.classList.add("ui-save-state");
  element.setAttribute("role", "status");
  function update(state = {}) {
    element.textContent = saveStateText(state);
    let kind = "saved";
    if (state.saving)
      kind = "saving";
    else if (state.dirty)
      kind = "dirty";
    element.dataset.state = kind;
  }
  return {element, update};
}

/**
 * 저장 안 한 편집이 있으면 창을 닫거나 새로 고칠 때 브라우저가 묻게 한다.
 * @param {() => boolean} isDirty 지금 저장 안 한 편집이 있는가(저장 중도 true로 돌려주면 된다)
 * @returns {() => void} 경고를 떼는 함수
 */
export function guardUnload(isDirty) {
  const warn = event => {
    if (!isDirty()) return;
    event.preventDefault();
    event.returnValue = "";
  };
  addEventListener("beforeunload", warn);
  return () => removeEventListener("beforeunload", warn);
}

/**
 * 저장 안 한 편집을 버릴지 묻는다. 버리기를 고르면 true.
 * @param {{title?: string, message?: string|null}} [options] title: 버릴 대상이 편집이 아닐 때(예: 검수)
 * @returns {Promise<boolean>}
 */
export const confirmDiscard = ({title = "저장하지 않은 변경을 버릴까요?", message = null} = {}) =>
    confirmDialog({title, message, confirm: "버리기", danger: true});

/** 통합 화면의 문서 탭과 도구 탭에 편집 상태를 보낸다.
 * @param {SaveState} state @returns {void}
 */
export function reportDocumentState({dirty = false, saving = false} = {}) {
  if (window.parent === window) return;
  window.parent.postMessage({type: "jbro-studio:doc-state", dirty, saving}, "*");
}

/**
 * 연속 입력을 묶되 문서 저장 전에는 아직 타이머가 남은 요청까지 기다린다.
 * @param {()=>Promise<void>} write @param {number} delayMs @param {(error:Error)=>void} onError
 * @returns {{schedule:Function,flush:Function,cancel:Function}}
 */
export function deferredWrite(write, delayMs, onError) {
  let timer = null;
  let writing = Promise.resolve();
  let pending = false;
  function flush() {
    clearTimeout(timer);
    if (pending) {
      pending = false;
      writing = writing.catch(() => {}).then(write);
    }
    return writing;
  }
  return {
    schedule() {
      clearTimeout(timer);
      pending = true;
      timer = setTimeout(() => flush().catch(onError), delayMs)
    },
    flush,
    cancel() {
      clearTimeout(timer);
      pending = false;
    }
  };
}
