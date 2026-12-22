// project-tokens.mjs — 프로젝트 디자인 토큰(<라이브러리>/WebD/tokens/)을 읽는다. 해석은 jbro-studio 공용 tools/tokens가 한다.
import {existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from "node:fs";
import {join} from "node:path";

import {PRESET_FOLDER} from "../document/project-settings.mjs";
import {studioModule} from "../../scripts/studio-link.mjs";

/** 프로젝트 안 토큰 폴더 @param {string} root 프로젝트 폴더 */
export const tokenFolder = root => join(root, PRESET_FOLDER, "tokens");

/** 경로가 속한 프로젝트 폴더. 프로젝트 밖이면 null. @param {string} path @returns {Promise<string|null>} */
export async function projectRoot(path) {
  const {findProject} = await studioModule("scripts/project.mjs");
  try {
    return findProject(path).root;
  } catch (error) {
    if (error.code === 3) return null;
    throw error;
  }
}

/** 토큰 밖 값 검사 설정 파일(토큰 폴더 안). 토큰 파일로는 읽지 않고, 서명에는 넣어 바뀌면 편집기가 다시 읽는다. */
export const LINT_FILE = "webd.lint.json";

/**
 * 프로젝트 허용 값. "320px"는 모든 속성, "width: 320px"는 그 속성에서만 토큰 밖 값으로 보지 않는다.
 * 파일이 없거나 읽지 못하면 빈 목록. @param {string} root @returns {string[]}
 */
export function lintAllow(root) {
  try {
    const allow = JSON.parse(readFileSync(join(tokenFolder(root), LINT_FILE), "utf8")).allow;
    return Array.isArray(allow) ? allow.filter(entry => typeof entry === "string") : [];
  } catch {
    return [];
  }
}

/**
 * 허용 값을 하나 더한다(이미 있으면 그대로). @param {string} root @param {string} entry @returns {string[]} 새 목록
 */
export function addLintAllow(root, entry) {
  const value = String(entry ?? "").trim().replace(/\s*:\s*/, ": ");
  if (!value) throw Object.assign(new Error("허용할 값이 비었습니다."), {code: 1});
  const folder = tokenFolder(root);
  const file = join(folder, LINT_FILE);
  let doc = {};
  try {
    doc = JSON.parse(readFileSync(file, "utf8"));
  } catch {}
  const allow = lintAllow(root);
  if (!allow.some(old => old.toLowerCase() === value.toLowerCase())) allow.push(value);
  mkdirSync(folder, {recursive: true});
  writeFileSync(file, JSON.stringify({...doc, allow}, null, 2) + "\n");
  return allow;
}

/** 토큰 폴더가 바뀌었는지 보는 짧은 서명(파일 이름·크기·수정 시각). 폴더가 없으면 "". @param {string} folder */
export function tokenSignature(folder) {
  if (!existsSync(folder)) return "";
  return readdirSync(folder)
      .filter(name => /\.(tokens|resolver)\.json$/i.test(name) || name === LINT_FILE)
      .sort()
      .map(name => {
        const stat = statSync(join(folder, name));
        return `${name}:${stat.size}:${stat.mtimeMs}`;
      })
      .join("|");
}

/**
 * 경로(프로젝트 폴더·.jstudio·그 안의 파일)가 속한 프로젝트의 토큰을 읽는다. 프로젝트 밖이면 코드 3.
 * @param {string} path
 * @returns {Promise<{root: string, folder: string, files: string[], modes: object[], problems: object[], css: string}>}
 */
export async function loadProjectTokens(path) {
  const {findProject} = await studioModule("scripts/project.mjs");
  const {loadTokenFolder} = await studioModule("tools/tokens/folder.mjs");
  const {root} = findProject(path);
  return {root, ...loadTokenFolder(tokenFolder(root))};
}

/**
 * 스타일 탭 토큰 선택기·토큰 밖 값 후보. 기본 모드 값으로 보이고, 별칭 토큰(의미 토큰)을 앞에 둔다.
 * varies: 모드(라이트·다크)마다 CSS 값이 다르면 true. 이런 토큰으로 바꾸면 다른 모드 화면이 달라진다.
 * @param {{modes: {tokens: Map<string, object>}[]}} project loadProjectTokens 결과
 * @returns {Promise<{path: string, name: string, type: string|null, css: string|null, alias: boolean,
 *   problem: string|null, varies: boolean}[]>}
 */
export async function tokenChoices(project) {
  const mode = project.modes[0];
  if (!mode) return [];
  const {cssName, cssValue} = await studioModule("tools/tokens/css.mjs");
  const cssOf = token => (!token || token.value === null ? null : cssValue(token.type, token.value));
  return [...mode.tokens.values()]
      .map(token => ({
             path: token.path,
             name: cssName(token.path),
             type: token.type,
             css: cssOf(token),
             alias: token.aliasOf !== null,
             problem: token.problems[0]?.message ?? null,
             varies: project.modes.some(other => cssOf(other.tokens.get(token.path)) !== cssOf(token)),
           }))
      .sort((a, b) => Number(b.alias) - Number(a.alias) || a.path.localeCompare(b.path, "en", {numeric: true}));
}
