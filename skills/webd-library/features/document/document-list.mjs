// document-list.mjs — 폴더 아래의 .jwebd 문서를 찾고 이름·태그·날짜로 거른다. CLI list와 가져오기가 쓴다.
import {readdirSync, readFileSync} from "node:fs";
import {basename, extname, join} from "node:path";

import {usage} from "../../scripts/cli-common.mjs";
import {documentFormat} from "./document-format.mjs";
import {CATEGORIES, KINDS} from "./document-store.mjs";

const EXTENSION = ".jwebd";
const SORTS = {
  created: entry => entry.createdAt,
  updated: entry => entry.updatedAt,
  name: entry => entry.name,
  category: entry => `${entry.category}\u0000${entry.name}`
};

/** 폴더 아래의 .jwebd 경로. 점으로 시작하는 폴더와 바로 가기는 보지 않는다. @param {string} dir @returns {string[]} */
export function documentPaths(dir) {
  return readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    if (entry.name.startsWith(".")) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return documentPaths(path);
    return entry.isFile() && extname(entry.name).toLowerCase() === EXTENSION ? [path] : [];
  });
}

/**
 * 문서들의 메타데이터를 읽는다. 이름은 파일 이름이다. 읽지 못한 파일은 결과에서 빼고 따로 돌려준다.
 * @param {string} dir @returns {Promise<{entries: object[], broken: {path: string, reason: string}[]}>}
 */
export async function readDocuments(dir) {
  const format = await documentFormat();
  const entries = [], broken = [];
  for (const path of documentPaths(dir)) {
    try {
      const meta = JSON.parse(format.validate(readFileSync(path), "preset").get("meta.json").toString("utf8"));
      entries.push({...meta, path, name: basename(path, extname(path))});
    } catch (error) {
      broken.push({path, reason: error.message});
    }
  }
  return {entries, broken};
}

/**
 * @param {object[]} entries readDocuments의 entries
 * @param {{sort?: string, order?: string, since?: string, until?: string, category?: string, kind?: string, tag?: string,
 *   q?: string}} [options] since·until은 YYYY-MM-DD이고 정렬이 updated면 수정일, 아니면 저장일로 거른다
 * @returns {object[]} 기본은 최근에 저장한 것부터 @throws 코드 1: 쓸 수 없는 값
 */
export function queryDocuments(entries, {sort = "created", order, since, until, category, kind, tag, q = ""} = {}) {
  const direction = order ?? (sort === "name" || sort === "category" ? "asc" : "desc");
  if (!Object.hasOwn(SORTS, sort)) throw usage(`정렬은 ${Object.keys(SORTS).join(", ")} 중 하나입니다.`);
  if (!["asc", "desc"].includes(direction)) throw usage("순서는 asc 또는 desc입니다.");
  if ([since, until].some(day => day && !/^\d{4}-\d{2}-\d{2}$/.test(day))) throw usage("기간은 YYYY-MM-DD 형식입니다.");
  if (category && !CATEGORIES.includes(category)) throw usage(`분류는 ${CATEGORIES.join(", ")} 중 하나입니다.`);
  if (kind && !KINDS.includes(kind)) throw usage(`종류는 ${KINDS.join(", ")} 중 하나입니다.`);
  const text = q.toLowerCase(), key = SORTS[sort];
  const found = entries.filter(entry => {
    const day = (sort === "updated" ? entry.updatedAt : entry.createdAt).slice(0, 10);
    return (!since || day >= since) && (!until || day <= until) && (!category || entry.category === category) &&
        (!kind || entry.kind === kind) && (!tag || entry.tags.includes(tag)) &&
        [entry.name, entry.description, ...entry.tags].join(" ").toLowerCase().includes(text);
  });
  found.sort((a, b) => key(a).localeCompare(key(b), "ko") || a.path.localeCompare(b.path, "ko"));
  return direction === "desc" ? found.reverse() : found;
}
