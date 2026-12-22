// project-components.mjs — 프로젝트 .jwebd 문서를 읽어 컴포넌트 마스터와 쓰는 곳을 모은다. 편집기 서버와 CLI가 함께 쓴다.
// 문서 HTML은 파일 크기·수정 시각이 같으면 다시 풀지 않는다(편집기 서버가 1초마다 서명을 본다).
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, relative} from "node:path";
import {documentFormat} from "../document/document-format.mjs";
import {documentPaths} from "../document/document-list.mjs";
import {fileTarget, openDocument} from "../document/document-session.mjs";
import {PRESET_FOLDER} from "../document/project-settings.mjs";
import {
  componentCss,
  componentLibrary,
  readMaster,
  stripComponentBlock,
  syncInstances,
  validName
} from "../../ui/components.mjs";
import {stripTokenBlock} from "../tokens/token-block.mjs";

const cache = new Map();

/** 프로젝트 문서들의 크기·수정 시각 서명. 바뀌면 마스터를 다시 읽는다. @param {string} root */
export function componentSignature(root) {
  return documentPaths(root)
      .map(path => {
        try {
          const {size, mtimeMs} = statSync(path);
          return `${path}:${size}:${mtimeMs}`;
        } catch {
          return path;
        }
      })
      .join("|");
}

/** 토큰·컴포넌트 블록을 뺀 문서 HTML */
export const ownHtml = html => stripComponentBlock(stripTokenBlock(html).html).html;

/**
 * 프로젝트 문서마다 HTML(블록을 뺀 것). 읽지 못한 문서는 broken으로.
 * @param {string} root @returns {Promise<{docs: {path: string, html: string}[], broken: {path: string, reason: string}[]}>}
 */
export async function projectDocuments(root) {
  const format = await documentFormat();
  const docs = [], broken = [];
  for (const path of documentPaths(root)) {
    try {
      const {size, mtimeMs} = statSync(path);
      const stamp = `${size}:${mtimeMs}`;
      let entry = cache.get(path);
      if (entry?.stamp !== stamp) {
        const html = format.validate(readFileSync(path), "preset").get("component.html").toString("utf8");
        entry = {stamp, html: ownHtml(html)};
        cache.set(path, entry);
      }
      docs.push({path, html: entry.html});
    } catch (error) {
      broken.push({path, reason: error.message});
    }
  }
  return {docs, broken};
}

/**
 * 프로젝트 컴포넌트 목록.
 * @param {string} root
 * @returns {Promise<{masters: Map<string, object>, duplicates: object[], usage: Map<string, object[]>,
 *   docs: object[], broken: object[]}>}
 */
export async function loadComponents(root) {
  const {docs, broken} = await projectDocuments(root);
  return {...componentLibrary(docs), docs, broken};
}

/**
 * 편집기에 줄 컴포넌트 상태. 문서 원문과 프로젝트 마스터로 계산한다.
 * @param {string|null} root 프로젝트 폴더(밖이면 null) @param {string} raw 문서 원문
 * @returns {Promise<{project: boolean, css: string, stored: string, self: string|null, masters: object[],
 *   updated: string[], missing: string[], count: number, duplicates: object[]}>}
 *   css는 저장할 블록 안쪽 글(stored는 지금 파일에 든 것), masters는 편집기가 같은 계산(ui/components.mjs)을
 *   하도록 마스터 원문(root)·CSS·안에 든 컴포넌트(uses)와 쓰는 곳(usage)을 담는다
 */
export async function documentComponents(root, raw) {
  const stored = stripComponentBlock(stripTokenBlock(raw).html).css;
  const html = ownHtml(raw);
  const self = readMaster(html)?.name ?? null;
  if (!root)
    return {project: false, css: stored, stored, self, masters: [], updated: [], missing: [], count: 0, duplicates: []};
  const {masters, usage, duplicates} = await loadComponents(root);
  const sync = syncInstances(html, masters);
  return {
    project: true,
    css: componentCss(html, masters),
    stored,
    self,
    masters: [...masters.values()].map(
        master => ({
          name: master.name,
          path: relative(root, master.path),
          variants: master.variants,
          slots: master.slots,
          dropped: master.dropped,
          root: master.root,
          css: master.css,
          uses: master.uses,
          file: master.path,
          usage: (usage.get(master.name) ?? []).map(({path, count}) => ({path: relative(root, path), count}))
        })),
    updated: sync.updated,
    missing: sync.missing,
    count: sync.count,
    duplicates: duplicates.map(({name, paths}) => ({name, paths: paths.map(path => relative(root, path))}))
  };
}

/** 새 마스터 문서 위치: <라이브러리>/WebD/components/<이름>.jwebd */
export const masterPath = (root, name) => join(root, PRESET_FOLDER, "components", name + ".jwebd");

/**
 * 마스터 문서를 새로 만든다. 이름이 겹치거나 파일이 있으면 만들지 않는다.
 * @param {string} root 프로젝트 폴더 @param {string} name @param {string} html 마스터 문서 HTML(본문 첫 요소가 마스터)
 * @returns {Promise<string>} 만든 파일 경로 @throws 코드 1 잘못된 이름·문서, 2 이름이 이미 있음
 */
export async function createMaster(root, name, html) {
  const fail = (message, code) => Object.assign(new Error(message), {code});
  if (!validName(name)) throw fail("이름은 영문 소문자·숫자·하이픈으로, 글자로 시작해야 합니다.", 1);
  if (readMaster(html)?.name !== name) throw fail("본문 첫 요소가 이 이름의 마스터가 아닙니다.", 1);
  const {masters} = await loadComponents(root);
  const path = masterPath(root, name);
  if (masters.has(name) || existsSync(path)) throw fail(`이미 있는 컴포넌트입니다: ${name}`, 2);
  const dir = mkdtempSync(join(tmpdir(), "webd-master-"));
  try {
    const file = join(dir, name + ".html");
    writeFileSync(file, html);
    mkdirSync(join(root, PRESET_FOLDER, "components"), {recursive: true});
    const session = await openDocument({...fileTarget(file), metadata: {kind: "component"}});
    try {
      session.commit({path});
    } finally {
      session.cleanup();
    }
    return path;
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}
