// library-folders.mjs — 라이브러리의 가상 폴더. 문서 파일은 옮기지 않고 <라이브러리>/.folders.json에 소속만 적는다.
//   {version: 2, folders: ["JBRO", "JBRO/버튼"], items: {"<라이브러리 기준 상대 경로>": "JBRO/버튼"}}
// items에 없는 문서는 맨 위(폴더 없음)에 있다. 폴더 이름은 "/"로 나눈 경로다.
import {randomUUID} from "node:crypto";
import {readFileSync, renameSync, rmSync, writeFileSync} from "node:fs";
import {join} from "node:path";

export const FOLDERS_FILE = ".folders.json";
const fail = (message, code = 1) => Object.assign(new Error(message), {code});
const BAD = /[<>:"\\|?*\x00-\x1f]|^\.|[. ]$/;

/** 폴더 경로를 정리한다. 빈 값은 맨 위("") @param {unknown} raw @returns {string} @throws 코드 1 */
export function folderPath(raw) {
  const parts = String(raw ?? "").split("/").map(part => part.trim()).filter(Boolean);
  if (parts.some(part => part.length > 80 || BAD.test(part)) || parts.length > 8)
    throw fail(`폴더 이름으로 쓸 수 없습니다: ${String(raw ?? "")}`);
  return parts.join("/");
}

const inside = (path, folder) => path === folder || path.startsWith(folder + "/");
const parentFolder = folder => folder.includes("/") ? folder.slice(0, folder.lastIndexOf("/")) : "";

/** @param {string} root @returns {{folders: string[], items: Record<string, string>}} */
export function readFolders(root) {
  try {
    const data = JSON.parse(readFileSync(join(root, FOLDERS_FILE), "utf8"));
    const folders = Array.isArray(data.folders) ? data.folders.map(String) : [];
    const items = data.items && typeof data.items === "object" ? {...data.items} : {};
    return normalize({folders, items});
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return {folders: [], items: {}};
    throw error;
  }
}

/** 상위 폴더를 채우고 정렬한다 */
function normalize({folders, items}) {
  const all = new Set();
  const add = folder => {
    for (let path = folder; path; path = parentFolder(path))
      all.add(path);
  };
  for (const folder of folders)
    add(folder);
  for (const [rel, folder] of Object.entries(items)) {
    if (!folder) delete items[rel];
    else add(folder);
  }
  return {folders: [...all].sort((a, b) => a.localeCompare(b, "ko")), items};
}

function writeFolders(root, data) {
  const temp = join(root, FOLDERS_FILE + "." + randomUUID());
  try {
    writeFileSync(temp, JSON.stringify({version: 2, ...normalize(data)}, null, 2) + "\n", {flag: "wx"});
    renameSync(temp, join(root, FOLDERS_FILE));
  } finally {
    rmSync(temp, {force: true});
  }
  return readFolders(root);
}

/** 문서가 든 폴더 @param {{items: Record<string, string>}} data @param {string} rel */
export const folderOf = (data, rel) => data.items[rel] ?? "";

/** @param {string} root @param {unknown} raw */
export function addFolder(root, raw) {
  const folder = folderPath(raw);
  if (!folder) throw fail("폴더 이름이 없습니다.");
  const data = readFolders(root);
  if (data.folders.includes(folder)) throw fail(`이미 있는 폴더입니다: ${folder}`);
  return writeFolders(root, {...data, folders: [...data.folders, folder]});
}

/** 폴더와 그 안 폴더·문서의 소속을 새 이름으로 옮긴다. @param {string} root @param {unknown} from @param {unknown} to */
export function renameFolder(root, from, to) {
  const source = folderPath(from), target = folderPath(to);
  if (!source || !target) throw fail("폴더 이름이 없습니다.");
  if (inside(target, source) && target !== source) throw fail("폴더를 자기 안으로 옮길 수 없습니다.");
  const data = readFolders(root);
  if (!data.folders.includes(source)) throw fail(`없는 폴더입니다: ${source}`, 3);
  if (target !== source && data.folders.includes(target)) throw fail(`이미 있는 폴더입니다: ${target}`);
  const move = path => inside(path, source) ? target + path.slice(source.length) : path;
  const items = Object.fromEntries(Object.entries(data.items).map(([rel, folder]) => [rel, move(folder)]));
  return writeFolders(root, {folders: data.folders.map(move), items});
}

/** 폴더를 지우고 그 안 문서는 상위 폴더로 올린다. 문서 파일은 그대로다. @param {string} root @param {unknown} raw */
export function removeFolder(root, raw) {
  const folder = folderPath(raw);
  const data = readFolders(root);
  if (!folder || !data.folders.includes(folder)) throw fail(`없는 폴더입니다: ${folder}`, 3);
  const up = parentFolder(folder);
  const items = Object.fromEntries(
      Object.entries(data.items).map(([rel, path]) => [rel, inside(path, folder) ? up : path]));
  return writeFolders(root, {folders: data.folders.filter(path => !inside(path, folder)), items});
}

/** 문서들을 폴더로 옮긴다("" = 맨 위). @param {string} root @param {string[]} rels @param {unknown} raw */
export function moveDocuments(root, rels, raw) {
  const folder = folderPath(raw);
  const data = readFolders(root);
  if (folder && !data.folders.includes(folder)) throw fail(`없는 폴더입니다: ${folder}`, 3);
  for (const rel of rels)
    data.items[rel] = folder;
  return writeFolders(root, data);
}

/** 문서 하나를 폴더에 넣는다. 폴더가 없으면 만든다. @param {string} root @param {string} rel @param {unknown} raw */
export function assignFolder(root, rel, raw) {
  const data = readFolders(root);
  data.items[rel] = folderPath(raw);
  return writeFolders(root, data);
}

/** 문서 경로가 바뀌거나 지워졌을 때 소속을 따라 옮긴다. to가 null이면 지운다. */
export function followDocument(root, from, to) {
  const data = readFolders(root);
  if (!Object.hasOwn(data.items, from)) return data;
  if (to) data.items[to] = data.items[from];
  delete data.items[from];
  return writeFolders(root, data);
}
