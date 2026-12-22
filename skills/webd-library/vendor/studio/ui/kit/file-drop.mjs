// 파일 받기: 파일 선택 창 · 끌어 놓기 · 붙여넣기를 같은 규칙으로 받고, 받은 이미지는 같은 썸네일로 보인다.
// 파일 내려받기: 만든 Blob을 파일 이름으로 내려받게 한다(saveBlob).
// accept는 MIME("image/png", "image/*")이나 확장자(".psd")의 배열. 맞지 않는 파일은 빼고 한 번 알린다.
import {alertDialog} from "./feedback.mjs";
import {icon} from "./icons.mjs";
import {showSkeleton} from "./loading.mjs";
import {emptyState, studioElement as el} from "./studio-ui.mjs";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const IMAGE_REJECT = "PNG·JPEG·WebP 이미지를 넣어 주세요";

function matchesRule(file, rule) {
  if (rule.startsWith(".")) return file.name.toLowerCase().endsWith(rule.toLowerCase());
  if (rule.endsWith("/*")) return file.type.startsWith(rule.slice(0, -1));
  return file.type === rule;
}
const matches = (file, accept) => accept.some(rule => matchesRule(file, rule));

/**
 * 받을 수 있는 파일만 고른다.
 * @param {FileList|File[]|null|undefined} list
 * @param {string[]} [accept] 기본 IMAGE_TYPES
 * @returns {File[]}
 */
export const acceptedFiles = (list, accept = IMAGE_TYPES) => [...(list ?? [])].filter(file => matches(file, accept));

/** PNG·JPEG·WebP만 고른다. */
export const imageFiles = list => acceptedFiles(list, IMAGE_TYPES);

function deliver(list, onFiles, {accept, multiple, reject}) {
  const all = [...(list ?? [])];
  let files = acceptedFiles(all, accept);
  if (files.length !== all.length)
    alertDialog({title: reject ?? (accept === IMAGE_TYPES ? IMAGE_REJECT : "넣을 수 있는 파일이 아니에요")});
  if (!multiple) files = files.slice(0, 1);
  if (files.length) onFiles(files);
}

/**
 * 숨은 파일 선택 창. open()으로 열고, 고른 파일을 onFiles(files)로 넘긴다. 같은 파일을 다시 골라도 동작한다.
 * @param {(files: File[]) => void} onFiles
 * @param {{accept?: string[], multiple?: boolean, label?: string, reject?: string}} [options]
 * @returns {{input: HTMLInputElement, open: () => void}}
 */
export function filePicker(onFiles, {accept = IMAGE_TYPES, multiple = false, label = "파일 선택", reject} = {}) {
  const input = el("input", {type: "file", accept: accept.join(","), multiple, hidden: true, "aria-label": label});
  input.addEventListener("change", () => {
    const files = [...input.files];
    input.value = "";
    deliver(files, onFiles, {accept, multiple, reject});
  });
  return {input, open: () => input.click()};
}

/**
 * 영역에 끌어 놓기·붙여넣기로 파일을 받는다. 끄는 동안 영역에 data-dragover가 붙는다.
 * 입력칸에서 붙여넣은 글자는 건드리지 않는다.
 * @param {HTMLElement} area
 * @param {(files: File[]) => void} onFiles
 * @param {{accept?: string[], multiple?: boolean, busy?: () => boolean, paste?: boolean, reject?: string,
 *   signal?: AbortSignal}} [options] signal이 끝나면 받기를 멈춘다(같은 영역을 다시 쓰는 창)
 */
export function acceptFiles(
    area, onFiles, {accept = IMAGE_TYPES, multiple = true, busy = () => false, paste = true, reject, signal} = {}) {
  area.classList.add("ui-drop-target");
  let depth = 0;
  const listen = (type, handler) => area.addEventListener(type, handler, {signal});
  const mark = on => {
    if (on)
      area.dataset.dragover = "";
    else
      delete area.dataset.dragover;
  };
  const hasFiles = event => event.dataTransfer?.types.includes("Files");
  listen("dragenter", event => {
    if (!hasFiles(event) || busy()) return;
    depth++;
    mark(true);
  });
  listen("dragleave", event => {
    if (!hasFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) mark(false);
  });
  listen("dragover", event => {
    if (!hasFiles(event) || busy()) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  listen("drop", event => {
    depth = 0;
    mark(false);
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    if (!busy()) deliver(event.dataTransfer.files, onFiles, {accept, multiple, reject});
  });
  if (paste)
    listen("paste", event => {
      if (busy() || event.target.closest?.("input, textarea, [contenteditable]") || !event.clipboardData?.files.length)
        return;
      event.preventDefault();
      deliver(event.clipboardData.files, onFiles, {accept, multiple, reject});
    });
}

/**
 * 파일을 받는 빈 자리(.ui-empty.ui-drop): 아이콘 · 한 문장 · 선택 버튼. 끌어 놓기·붙여넣기(눌러서 포커스 뒤 Ctrl+V)도 받는다.
 * @param {(files: File[]) => void} onFiles
 * @param {{accept?: string[], multiple?: boolean, busy?: () => boolean, label?: string, button?: string,
 *   glyph?: string, reject?: string}} [options]
 * @returns {HTMLElement}
 */
export function dropZone(onFiles, {
  accept = IMAGE_TYPES,
  multiple = true,
  busy = () => false,
  label = "이미지를 넣어요",
  button = "이미지 선택…",
  glyph = "image",
  reject
} = {}) {
  const picker = filePicker(onFiles, {accept, multiple, label: button, reject});
  const zone = emptyState(icon(glyph), label, {
    className: "ui-drop",
    actions: el("button", {type: "button", class: "ui-control", text: button, onclick: () => picker.open()})
  });
  zone.tabIndex = 0;
  zone.setAttribute("aria-label", label);
  zone.dataset.tip = "끌어 놓거나 이곳을 누르고 Ctrl+V";
  zone.append(picker.input);
  acceptFiles(zone, onFiles, {accept, multiple, busy, reject});
  return zone;
}

/**
 * 이미지 썸네일(.ui-thumb): 투명 배경 칸 + 불러오는 동안 스켈레톤. 누르면 새 탭에서 원본을 연다.
 * 크기는 도구 CSS가 className으로 정한다.
 * @param {string} src
 * @param {string} alt
 * @param {{className?: string, href?: string|null, tip?: string}} [options] href가 null이면 링크 없이 그림만
 * @returns {HTMLElement}
 */
export function imageThumb(src, alt, {className = "", href = src, tip = alt} = {}) {
  const img = el("img", {src, alt, loading: "lazy"});
  const classes = ["ui-thumb", "ui-checkerboard", className].filter(Boolean).join(" ");
  const frame = href ?
      el("a", {class: classes, href, target: "_blank", rel: "noreferrer", "data-tip": `${tip}\n새 탭에서 보기`}, img) :
      el("span", {class: classes, "data-tip": tip}, img);
  showSkeleton(frame, img);
  return frame;
}

// 내려받기가 시작되기 전에 주소를 풀면 브라우저에 따라 내려받기가 취소된다. 큰 파일도 넉넉히 기다린다.
const REVOKE_AFTER = 30000;

/**
 * Blob을 파일 이름으로 내려받게 한다.
 * @param {Blob} blob
 * @param {string} name 저장할 파일 이름(확장자 포함)
 */
export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  el("a", {href: url, download: name}).click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER);
}
