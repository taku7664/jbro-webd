// project.mjs — WebD 라이브러리를 jbro-studio 프로젝트 자리에 둔다.
// 표지 파일(.webd-library)이 있는 폴더가 라이브러리다. 문서·토큰·컴포넌트·시스템 출력이 그 아래에 있고, 폴더는 가상 폴더로 나눈다.
import {existsSync, mkdirSync, statSync, writeFileSync} from "node:fs";
import {homedir} from "node:os";
import {basename, dirname, join, resolve} from "node:path";

export const LIBRARY_MARK = ".webd-library";
const fail = (message, code) => Object.assign(new Error(message), {code});

/** 기본 라이브러리 위치. 환경변수 WEBD_STUDIO, 없으면 ~/.webd/studio. @returns {string} */
export const defaultLibrary = (env = process.env) => resolve(env.WEBD_STUDIO || join(homedir(), ".webd", "studio"));

/** 라이브러리 폴더를 만들고 표지를 남긴다. @param {string} dir @returns {string} */
export function ensureLibrary(dir) {
  const root = resolve(dir);
  mkdirSync(root, {recursive: true});
  if (!existsSync(join(root, LIBRARY_MARK))) writeFileSync(join(root, LIBRARY_MARK), "", {flag: "a"});
  return root;
}

/** 경로가 속한 라이브러리. 밖이면 code 3. @param {string} path @returns {{root: string, name: string}} */
export function findProject(path) {
  const start = resolve(path);
  if (!existsSync(start)) throw fail(`경로를 찾지 못했습니다: ${start}`, 3);
  let dir = statSync(start).isDirectory() ? start : dirname(start);
  for (;;) {
    if (existsSync(join(dir, LIBRARY_MARK))) return {root: dir, name: basename(dir)};
    const parent = dirname(dir);
    if (parent === dir) throw fail(`WebD 라이브러리 안이 아닙니다: ${start}`, 3);
    dir = parent;
  }
}

/** 시험과 도구가 라이브러리를 새로 만들 때. 이미 있으면 그대로 쓴다. @param {string} dir @returns {{root: string, name: string}} */
export function createProject(dir) {
  const root = ensureLibrary(dir);
  return {root, name: basename(root)};
}
