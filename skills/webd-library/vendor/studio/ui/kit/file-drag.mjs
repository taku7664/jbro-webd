// file-drag.mjs — 프로젝트 파일을 폴더로 끌어 옮기기. 트리와 카드 보기가 함께 써서 서로의 폴더로도 옮긴다.
const DRAG_TYPE = "application/x-jbro-project-file";
const HOVER_MS = 700;

/** 경로의 상위 폴더 */
export const parentOf = path => path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")));
/** path가 dir 자신이거나 그 안에 있는지 */
export const isInside = (path, dir) => path === dir || (path.startsWith(dir) && /[\\/]/.test(path[dir.length]));

let dragged = null;  // 지금 끄는 항목의 경로. 끄는 화면과 놓는 화면이 달라도 같은 문서 안이라 함께 본다

/**
 * @param {HTMLElement} root 끌기와 놓기를 받는 영역. 끌 항목은 쓰는 쪽이 draggable로 표시한다
 * @param {object} options
 * @param {(node: Element) => string|null} options.pathAt 그 자리의 항목 경로
 * @param {(node: Element) => {dir: string, node: HTMLElement}|null} options.folderAt 그 자리에 놓으면 들어갈 폴더와 강조할 요소
 * @param {(path: string, dir: string) => void} options.move
 * @param {(node: HTMLElement) => void} [options.hover] 끌면서 한 폴더 위에 잠시 머물 때
 */
export function bindFileDrag(root, {pathAt, folderAt, move, hover = () => {}}) {
  let over = null, timer = 0;
  function setOver(node) {
    if (over === node) return;
    clearTimeout(timer);
    over?.removeAttribute("data-dragover");
    over = node;
    if (!node) return;
    node.setAttribute("data-dragover", "");
    timer = setTimeout(() => hover(node), HOVER_MS);
  }
  function targetOf(event) {
    const target = dragged && folderAt(event.target);
    return target && !isInside(target.dir, dragged) && target.dir !== parentOf(dragged) ? target : null;
  }
  root.addEventListener("dragstart", event => {
    const path = event.target.closest && pathAt(event.target);
    if (!path) return;
    dragged = path;
    event.dataTransfer.setData(DRAG_TYPE, path);
    event.dataTransfer.effectAllowed = "move";
  });
  // 빠르게 끌어 놓으면 dragover 없이 끝날 수 있어 들어갈 때(dragenter)부터 받는다.
  function accept(event) {
    const target = targetOf(event);
    setOver(target?.node ?? null);
    if (!target) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }
  root.addEventListener("dragenter", accept);
  root.addEventListener("dragover", accept);
  root.addEventListener("dragleave", event => {
    if (!root.contains(event.relatedTarget)) setOver(null);
  });
  root.addEventListener("drop", event => {
    const target = targetOf(event), path = dragged;
    setOver(null);
    dragged = null;
    if (!target) return;
    event.preventDefault();
    move(path, target.dir);
  });
  root.addEventListener("dragend", () => {
    setOver(null);
    dragged = null;
  });
}
