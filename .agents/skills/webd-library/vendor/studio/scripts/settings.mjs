// settings.mjs — WebD 스튜디오 설정(화면 테마와 작업 종류별 동시 실행 한도). 파일: <WEBD_HOME 또는 ~/.webd>/settings.json
// 셸 안의 도구 화면도 이 값 하나를 읽고 쓴다(도구 서버가 이 모듈을 불러 씀).
import {mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {homedir} from "node:os";
import {join} from "node:path";
import {UI_THEMES, isUiTheme} from "../ui/kit/ui-themes.mjs";

// 테마 목록은 공용 UI(ui/kit/ui-themes.mjs)에 하나만 있다. 셸 화면과 도구 화면이 같은 목록·같은 색을 쓴다.
export const THEMES = [{id: "system", name: "시스템 설정 따르기", scheme: "auto"}, ...UI_THEMES];
export const isTheme = (id) => isUiTheme(id);

export const settingsDir = (env = process.env) => env.WEBD_HOME || join(homedir(), ".webd");

// 한 종류를 동시에 몇 개까지 돌릴지. 같은 기계에서 함께 도는 수라 크게 두지 않는다.
// gen은 바깥 API를 기다리는 시간이 대부분이라 둘, 파츠 분리·내보내기는 이 기계의 CPU·브라우저를 쓰므로 하나.
export const DEFAULT_LIMITS = {
  gen: 2,
  export: 1,
  parts: 1
};
export const DEFAULT_LIMIT = 2;  // 위에 없는 종류
export const LIMIT_MAX = 16;

const limitNumber = (value) => (Number.isInteger(value) && value >= 1 && value <= LIMIT_MAX ? value : null);

function limitsOf(raw) {
  const out = {};
  if (raw && typeof raw === "object") {
    for (const [kind, value] of Object.entries(raw)) {
      const n = limitNumber(value);
      if (typeof kind === "string" && kind.trim() && n) out[kind.trim()] = n;
    }
  }
  return out;
}

/** 작업 종류 하나의 동시 실행 한도. 설정에 없으면 기본값. */
export const jobLimit = (kind, dir = settingsDir()) =>
    readSettings(dir).jobLimits[kind] ?? DEFAULT_LIMITS[kind] ?? DEFAULT_LIMIT;

export function readSettings(dir = settingsDir()) {
  try {
    const s = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"));
    return {theme: isTheme(s?.theme) ? s.theme : "orbit", jobLimits: limitsOf(s?.jobLimits)};
  } catch (e) {
    if (e.code === "ENOENT" || e instanceof SyntaxError) return {theme: "orbit", jobLimits: {}};
    throw e;
  }
}

/** 설정 파일을 통째로 다시 쓴다(한 번에 하나씩 고치고 나머지는 그대로 둔다). */
function writeSettings(next, dir) {
  mkdirSync(dir, {recursive: true});
  const temp = join(dir, `settings.json.${randomUUID()}`);
  try {
    writeFileSync(temp, JSON.stringify(next, null, 2) + "\n", {flag: "wx"});
    renameSync(temp, join(dir, "settings.json"));
  } finally {
    rmSync(temp, {force: true});
  }
}

/** 작업 종류 하나의 한도를 적는다. 기본값과 같은 수를 주면 설정에서 지운다. */
export function writeJobLimit(kind, limit, dir = settingsDir()) {
  const name = typeof kind === "string" ? kind.trim() : "";
  if (!name) throw Object.assign(new Error("작업 종류가 필요해요(gen·export·parts…)."), {code: 1, status: 400});
  const n = limitNumber(limit);
  if (!n) throw Object.assign(new Error(`한도는 1~${LIMIT_MAX} 사이 정수예요: ${limit}`), {code: 1, status: 400});
  const current = readSettings(dir);
  const jobLimits = {...current.jobLimits};
  if (n === (DEFAULT_LIMITS[name] ?? DEFAULT_LIMIT))
    delete jobLimits[name];
  else
    jobLimits[name] = n;
  writeSettings({...current, jobLimits}, dir);
  return n;
}

export function writeTheme(theme, dir = settingsDir()) {
  if (!isTheme(theme))
    throw Object.assign(new Error(`모르는 테마: ${theme} (theme list로 확인)`), {code: 1, status: 400});
  mkdirSync(dir, {recursive: true});
  const next = {...readSettings(dir), theme};
  const temp = join(dir, `settings.json.${randomUUID()}`);
  try {
    writeFileSync(temp, JSON.stringify(next, null, 2) + "\n", {flag: "wx"});
    renameSync(temp, join(dir, "settings.json"));
  } finally {
    rmSync(temp, {force: true});
  }
  return theme;
}
