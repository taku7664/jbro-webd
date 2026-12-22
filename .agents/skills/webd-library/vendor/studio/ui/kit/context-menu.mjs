// context-menu.mjs — 오른쪽 클릭 메뉴 틀. 모양·키보드는 studio-ui.mjs의 renderMenu(메뉴 바와 같음)를 쓴다.
//
// 메뉴마다 이름(id)이 있고, 기본 항목 → 그 자리의 menu 옵션 → extendMenu로 등록한 추가 순서로 항목을 고친다.
// 각 단계는 (항목[], 맥락) => 항목[]인 함수다. 항목을 붙이거나, id로 찾아 빼거나 끄거나 바꿀 수 있다.
//   공용 메뉴 이름: "studio-tab"(통합 화면 도구 탭), "dock-tab"(도킹 패널 탭)
import {openMenu, tidyMenuItems} from "./studio-ui.mjs";
import {icon} from "./icons.mjs";

const extensions = new Map();  // 메뉴 이름 → Set(함수)

/** 이 문서의 메뉴 이름 하나에 항목을 고치는 함수를 붙인다. 떼는 함수를 돌려준다. */
export function extendMenu(id, extend) {
  if (!extensions.has(id)) extensions.set(id, new Set());
  extensions.get(id).add(extend);
  return () => extensions.get(id)?.delete(extend);
}

/**
 * 기본 항목에 menu 옵션과 등록된 추가를 차례로 적용한 항목 목록.
 * 추가 하나가 예외를 던지거나 배열·undefined가 아닌 값을 돌려주면 그 단계만 건너뛰고 앞 단계의 항목을 그대로 쓴다.
 */
export function composeMenu(id, defaults, context = {}, local = null) {
  let items = Array.isArray(defaults) ? [...defaults] : [];
  for (const extend of [local, ...(extensions.get(id) || [])]) {
    if (!extend) continue;
    try {
      // 받은 배열을 고치기만 하고 아무것도 돌려주지 않아도(undefined) 그 고친 배열을 쓴다.
      const copy = [...items], next = extend(copy, context);
      if (Array.isArray(next))
        items = next;
      else if (next === undefined)
        items = copy;
      else
        console.error(`메뉴 ${id} 추가 항목이 배열을 돌려주지 않아 건너뛰었어요`, next);
    } catch (error) {
      console.error(`메뉴 ${id} 추가 항목 오류`, error);
    }
  }
  return tidyMenuItems(items);
}

/**
 * root 안에서 selector에 맞는 요소를 오른쪽 클릭하거나, 그 요소에 포커스를 두고 메뉴 키·Shift+F10을 누르면 메뉴를 연다.
 * itemsFor(대상, 이벤트) → 항목[]. 비어 있으면 브라우저 기본 메뉴도 띄우지 않고 아무것도 하지 않는다.
 * 반환: 떼는 함수.
 */
export function bindContextMenu(root, selector, itemsFor, {label = null} = {}) {
  const events = new AbortController();
  const targetOf = node => {
    const target = node?.closest?.(selector);
    return target && root.contains(target) ? target : null;
  };
  let fromKey = false;  // 키로 연 메뉴가 열려 있는 동안 true
  function open(target, event, at, byKey = false) {
    const items = itemsFor(target, event);
    event.preventDefault();
    if (!items?.length) return;
    const close = openMenu(items, at, {
      label: typeof label === "function" ? label(target) : label,
      icon,
      onClose: () => {
        if (byKey) fromKey = false;
      },
      restoreFocus: () => {
        if (target.isConnected) target.focus({preventScroll: true});
      }
    });
    if (close && byKey) fromKey = true;
  }
  root.addEventListener("keydown", event => {
    const target = targetOf(event.target);
    if (!target || !(event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey))) return;
    event.stopPropagation();
    // 키로 연 메뉴는 대상 아래 왼쪽에 둔다. 브라우저가 키를 누르거나 뗄 때 뒤이어 보내는 contextmenu는
    // 그 메뉴가 열려 있는 동안 건너뛴다(마우스로 누르면 pointerdown이 먼저 메뉴를 닫는다).
    const r = target.getBoundingClientRect();
    open(target, event, {x: r.left, y: r.bottom}, true);
  }, {signal: events.signal});
  root.addEventListener("contextmenu", event => {
    const target = targetOf(event.target);
    if (!target) return;
    if (fromKey) {
      event.preventDefault();
      return;
    }
    open(target, event, {x: event.clientX, y: event.clientY});
  }, {signal: events.signal});
  return () => events.abort();
}
