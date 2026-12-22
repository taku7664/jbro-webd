// 단축키: 글자를 입력하는 칸인지 판별, 조합 맞추기("Mod+S"), 화면 전체 단축키 등록과 도움말 목록.
// 조합 표기: 수식 키(Mod·Ctrl·Shift·Alt)와 키 이름을 +로 잇는다. Mod는 Ctrl(맥은 ⌘)이다.
// 키 이름은 글자 하나("S", "?"), 또는 KeyboardEvent.key 이름("Delete", "F2", "Enter", "Escape", "ArrowUp"), 공백은 "Space".

// 키를 누르면 글자·값이 바뀌는 입력란 종류(체크박스·슬라이더·버튼은 빠진다)
const TEXT_ENTRY_TYPES = new Set(
    ["text", "search", "number", "url", "email", "tel", "password", "date", "time", "datetime-local", "month", "week"]);

/**
 * 키 입력이 글자·값을 고치는 칸(글 입력란, 여러 줄 입력, 목록 상자, 편집 가능한 영역)으로 가는가.
 * 이런 칸에서는 글자 하나짜리 단축키와 Delete를 실행하지 않는다.
 * @param {EventTarget|null} target 보통 event.target
 * @returns {boolean}
 */
export function editingField(target) {
  if (!target || target.nodeType !== 1) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === "TEXTAREA" || target.tagName === "SELECT") return true;
  return target.tagName === "INPUT" && TEXT_ENTRY_TYPES.has(String(target.type || "text").toLowerCase());
}

function parseShortcut(combo) {
  const parts = combo.split("+");
  // "Mod++"처럼 + 키 자체를 쓰면 마지막 빈 조각 둘이 생긴다
  const key = parts.at(-1) === "" ? "+" : parts.at(-1);
  const mods = new Set(parts.slice(0, parts.at(-1) === "" ? -2 : -1).map(m => m.toLowerCase()));
  return {key, mod: mods.has("mod") || mods.has("ctrl"), shift: mods.has("shift"), alt: mods.has("alt")};
}

/**
 * 키 이벤트가 조합과 맞는가. 글자 아닌 기호("?")는 Shift를 따지지 않는다(자판마다 Shift가 필요할 수 있다).
 * @param {{key: string, ctrlKey?: boolean, metaKey?: boolean, shiftKey?: boolean, altKey?: boolean}} event
 * @param {string} combo 예: "Mod+S", "Mod+Shift+Z", "?", "Delete", "Space"
 * @returns {boolean}
 */
export function matchShortcut(event, combo) {
  const {key, mod, shift, alt} = parseShortcut(combo);
  if (Boolean(event.ctrlKey || event.metaKey) !== mod || Boolean(event.altKey) !== alt) return false;
  if (key === "Space") return event.key === " " && Boolean(event.shiftKey) === shift;
  if (key.length === 1) {
    const letter = key.toLowerCase() !== key.toUpperCase();
    if (letter || /\d/.test(key))
      return event.key?.toLowerCase() === key.toLowerCase() && Boolean(event.shiftKey) === shift;
    return event.key === key;
  }
  return event.key === key && Boolean(event.shiftKey) === shift;
}

/**
 * 화면에 보일 조합 글자(툴팁·메뉴·도움말). "Mod+Shift+z" → "Ctrl+Shift+Z".
 * @param {string} combo
 * @returns {string}
 */
export function shortcutText(combo) {
  const {key} = parseShortcut(combo);
  const mods = combo.split("+").slice(0, key === "+" ? -2 : -1).map(m => m.toLowerCase() === "mod" ? "Ctrl" : m);
  return [...mods, key.length === 1 ? key.toUpperCase() : key].join("+");
}

/**
 * @typedef {object} Shortcut
 * @property {string|string[]} keys 조합 하나 또는 여럿
 * @property {(event: KeyboardEvent) => (void|false)} run 실행. false를 돌려주면 처리하지 않은 것으로 보고 다음 항목을 본다.
 * @property {string} [label] 도움말에 보일 이름. 없으면 도움말에 넣지 않는다.
 * @property {(event: KeyboardEvent) => boolean} [when] 지금 쓸 수 있는가
 * @property {boolean} [inField] 글 입력란에서도 실행(저장처럼 수식 키가 있는 조합)
 * @property {boolean} [inDialog] 대화상자가 열려 있어도 실행
 */

/**
 * 화면 전체 단축키를 등록한다. 한 키에 맞는 항목은 하나만 실행하고 브라우저 기본 동작을 막는다.
 * 이미 처리된 키(defaultPrevented), 한글 조합 중인 키는 건너뛴다.
 * @param {Shortcut[]} entries
 * @param {{target?: EventTarget, active?: () => boolean, signal?: AbortSignal}} [options]
 *   active: 이 묶음 전체를 지금 쓸 수 있는가(예: 편집 화면일 때만). signal: 끊으면 등록을 뗀다.
 * @returns {{dispose: () => void, help: () => [string, string][]}} help는 showShortcutHelp에 넘길 [조합, 이름] 목록
 */
export function bindShortcuts(entries, {target = document, active = null, signal} = {}) {
  const keysOf = entry => Array.isArray(entry.keys) ? entry.keys : [entry.keys];
  function handle(event) {
    if (event.defaultPrevented || event.isComposing || (active && !active())) return;
    for (const entry of entries) {
      if (!keysOf(entry).some(combo => matchShortcut(event, combo))) continue;
      if (!entry.inField && editingField(event.target)) continue;
      if (!entry.inDialog && document.querySelector("dialog[open]")) continue;
      if (entry.when && !entry.when(event)) continue;
      if (entry.run(event) === false) continue;
      event.preventDefault();
      return;
    }
  }
  target.addEventListener("keydown", handle, {signal});
  return {
    dispose: () => target.removeEventListener("keydown", handle),
    help: () =>
        entries.filter(entry => entry.label).flatMap(entry => keysOf(entry).map(c => [shortcutText(c), entry.label]))
  };
}

/**
 * 되돌리기(Ctrl+Z)·다시 하기(Ctrl+Shift+Z, Ctrl+Y) 항목. bindShortcuts에 그대로 넘긴다.
 * 글 입력칸에서는 기본으로 칸의 되돌리기를 쓴다. 칸에서 고치던 글자가 확정됐을 때만 편집기 기록을 쓰려면
 * inField를 켜고 when에서 그 칸을 거른다(예: kit history의 typing).
 * @param {{undo: () => void, redo: () => void, when?: (event: KeyboardEvent) => boolean, inField?: boolean}} options
 * @returns {Shortcut[]}
 */
export function historyShortcuts({undo, redo, when, inField = false}) {
  return [
    {keys: "Mod+Z", label: "되돌리기", when, inField, run: () => undo()},
    {keys: ["Mod+Shift+Z", "Mod+Y"], label: "다시 하기", when, inField, run: () => redo()}
  ];
}
