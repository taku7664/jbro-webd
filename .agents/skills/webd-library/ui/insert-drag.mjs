// insert-drag.mjs — 삽입 패널 카드를 캔버스로 끌어 놓기. 카드에 포인터를 잡아(setPointerCapture) 미리보기 iframe 위에서도
// 움직임을 받고, 캔버스 배율을 거꾸로 계산해 놓을 요소와 앞·뒤를 고른다. 놓을 자리는 화면 위 선으로 보인다.
// 조금만 움직이고 놓으면 끌기가 아니라 누르기(click)로 남는다. Esc는 끌기를 멈춘다.

const THRESHOLD = 5;
// 끄는 동안 카드가 다시 그려지면 포인터 잡기가 풀린다. 패널은 이 값을 보고 다시 그리기를 끝날 때로 미룬다.
let active = false;
export const insertDragActive = () => active;
export const INSERT_DRAG_END = "webd-insert-drag-end";

/**
 * 놓을 자리. 블록은 본문 바로 아래 요소 앞·뒤, 컴포넌트는 가리킨 요소 앞·뒤(인스턴스 안이면 그 인스턴스).
 * @param {Element|null} hit 가리킨 요소 @param {number} y 프레임 문서 좌표 @param {"block"|"component"} kind
 * @param {string} instanceAttr 인스턴스 속성 이름
 * @returns {{node: Element|null, where: "before"|"after"|"end"}}
 */
export function dropTarget(hit, y, kind, instanceAttr) {
  const body = hit?.ownerDocument?.body;
  if (!hit || !body || hit === body || hit === body.parentElement || !body.contains(hit))
    return {node: null, where: "end"};
  let node = kind === "block" ? hit.closest("body > *") : hit.closest(`[${instanceAttr}]`) ?? hit;
  // 인스턴스 안의 인스턴스면 가장 바깥 인스턴스 둘레에 놓는다(안은 마스터가 정한다)
  for (let up = node?.parentElement?.closest(`[${instanceAttr}]`); up;
       up = up.parentElement?.closest(`[${instanceAttr}]`))
    node = up;
  if (!node || node === body) return {node: null, where: "end"};
  const r = node.getBoundingClientRect();
  return {node, where: y < r.top + r.height / 2 ? "before" : "after"};
}

/**
 * 카드에서 끌기를 시작한다(pointerdown에서 부른다).
 * @param {PointerEvent} event
 * @param {{frame: HTMLIFrameElement, kind: "block"|"component", label: string, instanceAttr: string,
 *   drop: (target: {node: Element|null, where: string}) => void}} options
 *   drop: 미리보기 요소 기준 자리(편집기가 모델 요소로 바꾼다)
 */
export function startInsertDrag(event, {frame, kind, label, instanceAttr, drop}) {
  if (event.button !== 0) return;
  const source = event.currentTarget, x0 = event.clientX, y0 = event.clientY;
  let dragging = false, ghost = null, line = null, target = null;
  source.setPointerCapture(event.pointerId);
  active = true;

  function locate(x, y) {
    const doc = frame.contentDocument, r = frame.getBoundingClientRect();
    if (!doc?.body || x < r.left || x > r.right || y < r.top || y > r.bottom || !frame.offsetWidth) return null;
    const z = r.width / frame.offsetWidth;
    const fx = (x - r.left) / z, fy = (y - r.top) / z;
    const found = dropTarget(doc.elementFromPoint(fx, fy), fy, kind, instanceAttr);
    // 선 자리(화면 좌표)
    let box;
    if (found.node) {
      const b = found.node.getBoundingClientRect();
      box = {left: b.left, width: b.width, top: found.where === "before" ? b.top : b.bottom};
    } else {
      const last = doc.body.lastElementChild?.getBoundingClientRect();
      const b = doc.body.getBoundingClientRect();
      box = {left: b.left, width: b.width, top: last ? last.bottom : b.top};
    }
    return {...found, line: {left: r.left + box.left * z, top: r.top + box.top * z, width: box.width * z}};
  }

  function move(e) {
    if (!dragging) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) < THRESHOLD) return;
      dragging = true;
      ghost = Object.assign(document.createElement("div"), {className: "ins-ghost", textContent: label});
      line = Object.assign(document.createElement("div"), {className: "ins-drop-line"});
      line.setAttribute("aria-hidden", "true");
      document.body.append(ghost, line);
      document.body.classList.add("is-inserting");
    }
    ghost.style.translate = `${e.clientX + 12}px ${e.clientY + 12}px`;
    target = locate(e.clientX, e.clientY);
    line.hidden = !target;
    if (target) {
      line.style.translate = `${target.line.left}px ${target.line.top}px`;
      line.style.width = `${target.line.width}px`;
    }
  }

  function stop(commit) {
    source.removeEventListener("pointermove", move);
    source.removeEventListener("pointerup", up);
    source.removeEventListener("pointercancel", cancel);
    source.removeEventListener("lostpointercapture", cancel);
    removeEventListener("keydown", key, true);
    ghost?.remove();
    line?.remove();
    document.body.classList.remove("is-inserting");
    active = false;
    document.dispatchEvent(new Event(INSERT_DRAG_END));
    if (!dragging) return;
    // 끈 뒤에 오는 click은 넣기로 치지 않는다
    const swallow = e => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    source.addEventListener("click", swallow, {capture: true, once: true});
    setTimeout(() => source.removeEventListener("click", swallow, {capture: true}), 400);
    if (commit && target) drop({node: target.node, where: target.where});
  }
  const up = () => stop(true);
  const cancel = () => stop(false);
  const key = e => {
    if (e.key !== "Escape" || !dragging) return;
    e.preventDefault();
    e.stopPropagation();
    stop(false);
  };
  source.addEventListener("pointermove", move);
  source.addEventListener("pointerup", up);
  source.addEventListener("pointercancel", cancel);
  source.addEventListener("lostpointercapture", cancel, {once: true});
  addEventListener("keydown", key, true);
}
