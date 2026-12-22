// 포인터 끌기: 누르고 움직이고 떼기까지를 포인터 하나로 묶는다. 붓질·손잡이 끌기·범위 고르기가 같이 쓴다.
// 누른 포인터를 잡아(setPointerCapture) 요소 밖으로 나가도 움직임을 받고, 다른 포인터(두 번째 손가락)는 무시한다.

/**
 * @template S
 * @typedef {object} DragHandlers
 * @property {(event: PointerEvent) => S|false|null|undefined} start 누를 때. false·null·undefined를 돌려주면 끌기를
 *   시작하지 않는다. 돌려준 값이 끄는 동안의 상태(state)다
 * @property {(event: PointerEvent, state: S) => void} [move] 움직일 때
 * @property {(event: PointerEvent, state: S) => void} [end] 뗄 때
 * @property {(state: S) => void} [cancel] 브라우저가 끌기를 끊었을 때(pointercancel, 잡은 포인터를 잃음). 없으면
 *   아무것도 하지 않는다
 */

/**
 * 요소에 포인터 끌기를 붙인다.
 * @template S
 * @param {HTMLElement} target 누름을 받는 요소
 * @param {DragHandlers<S>} handlers
 * @param {{button?: number|null, capture?: (event: PointerEvent) => Element, signal?: AbortSignal}} [options]
 *   button: 받을 버튼(기본 0 = 왼쪽·펜·터치, null이면 모든 버튼). capture: 포인터를 잡을 요소(기본 target, target 안의 요소). 움직임·떼기는 늘 target에서
 *   받으므로, 끄는 중 잡은 요소가 다시 그려져 빠져도 target 위의 떼기는 받는다.
 *   signal: 끊으면 등록을 떼고, 끄는 중이면 cancel을 부른다
 * @returns {{active: () => boolean, dispose: () => void}} dispose는 signal을 끊는 것과 같다
 */
export function pointerDrag(target, {start, move, end, cancel}, {button = 0, capture = null, signal} = {}) {
  let drag = null;  // {id, state, holder}
  const own = event => drag && event.pointerId === drag.id;
  function release() {
    const {id, holder} = drag;
    drag = null;
    try {
      if (holder.hasPointerCapture?.(id)) holder.releasePointerCapture(id);
    } catch { /* 이미 놓인 포인터 */
    }
  }
  function down(event) {
    if (drag || (button !== null && event.button !== button)) return;
    const state = start(event);
    if (state === false || state == null) return;
    const holder = capture?.(event) ?? target;
    drag = {id: event.pointerId, state, holder};
    try {
      holder.setPointerCapture(event.pointerId);
    } catch { /* 합성 이벤트처럼 잡을 수 없는 포인터: 요소 위의 움직임만 받는다 */
    }
    target.addEventListener("pointermove", moved);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", lost);
    target.addEventListener("lostpointercapture", lost);
  }
  function detach() {
    target.removeEventListener("pointermove", moved);
    target.removeEventListener("pointerup", up);
    target.removeEventListener("pointercancel", lost);
    target.removeEventListener("lostpointercapture", lost);
  }
  function moved(event) {
    if (own(event)) move?.(event, drag.state);
  }
  function up(event) {
    if (!own(event)) return;
    const {state} = drag;
    detach();
    release();
    end?.(event, state);
  }
  function lost(event) {
    if (!own(event)) return;
    const {state} = drag;
    detach();
    release();
    cancel?.(state);
  }
  function dispose() {
    target.removeEventListener("pointerdown", down);
    if (!drag) return;
    const {state} = drag;
    detach();
    release();
    cancel?.(state);
  }
  if (signal?.aborted) return {active: () => false, dispose() {}};
  target.addEventListener("pointerdown", down);
  signal?.addEventListener("abort", dispose, {once: true});
  return {active: () => Boolean(drag), dispose};
}
