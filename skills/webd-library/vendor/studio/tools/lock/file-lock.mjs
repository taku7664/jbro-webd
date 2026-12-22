// 원본 파일 쓰기 잠금. 여러 도구(다른 플러그인 포함)가 같은 원본 파일을 동시에 덮어쓰지 않게 한다.
// 잠금은 <WEBD_HOME 또는 ~/.webd>/locks/files/<실제 경로 해시>.lock 파일이다. 같은 설정 폴더를 쓰는 도구끼리 공유한다.
// 잠금에는 프로세스 번호를 적는다. 임시 파일을 하드 링크로 잠금 이름에 붙여 내용이 빈 잠금이 보이는 순간이 없다.
// 이미 있으면: 주인이 살아 있으면 BUSY 오류, 죽었으면 보호 잠금(<잠금>.reclaim)을 잡은 프로세스 하나만 회수한 뒤 다시 잡는다.
import {createHash, randomUUID} from "node:crypto";
import {linkSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, unlinkSync, writeFileSync} from "node:fs";
import {homedir} from "node:os";
import {join, resolve} from "node:path";

const STALE_EMPTY = 10_000;  // 내용이 빈 잠금을 남은 것으로 볼 때까지(밀리초)
// Windows는 다른 프로세스가 지우는 중인 잠금을 열거나 그 이름에 링크하면 EPERM 등을 준다: 잠금이 바뀌는 중으로 본다
const IN_FLUX = new Set(["EPERM", "EACCES", "EBUSY"]);

const busy = () => Object.assign(new Error("다른 저장이 진행 중이에요."), {code: "BUSY"});
const defaultHome = () => resolve(process.env.WEBD_HOME || join(homedir(), ".webd"));

/** 파일 하나의 잠금 경로. 실제 경로(대소문자·링크를 푼 경로)로 정하므로 다른 이름으로 열어도 같은 잠금이다. */
export function fileLockPath(file, home = defaultHome()) {
  const key = createHash("sha256").update(realpathSync.native(resolve(file))).digest("hex").slice(0, 32);
  return join(home, "locks", "files", `${key}.lock`);
}

/**
 * 원본 파일 잠금을 잡고 fn을 실행한다. fn이 Promise를 돌려주면 끝날 때까지 잡고 있는다.
 * @param {string} file 쓸 원본 파일(있어야 한다)
 * @param {() => any} fn
 * @param {{home?: string}} [options] home: 잠금을 둘 설정 폴더(기본 WEBD_HOME 또는 ~/.webd)
 * @throws code "BUSY": 다른 프로세스가 같은 파일을 쓰는 중
 */
export function withFileLock(file, fn, {home} = {}) {
  const lock = fileLockPath(file, home);
  takeLock(lock);
  const release = () => {
    try {
      unlinkSync(lock);
    } catch {}
  };
  let result;
  try {
    result = fn();
  } catch (e) {
    release();
    throw e;
  }
  if (result && typeof result.then === "function") return result.finally(release);
  release();
  return result;
}

function takeLock(lock) {
  const dir = resolve(lock, "..");
  mkdirSync(dir, {recursive: true});
  const mine = join(dir, `.lock-${process.pid}-${randomUUID()}`);
  writeFileSync(mine, String(process.pid), {flag: "wx"});
  try {
    for (let attempt = 0;; attempt++) {
      try {
        linkSync(mine, lock);
        return;
      } catch (e) {
        if (e.code !== "EEXIST" && !IN_FLUX.has(e.code)) throw e;
        if (e.code !== "EEXIST" || attempt || !reclaim(lock, mine)) throw busy();
      }
    }
  } finally {
    rmSync(mine, {force: true});
  }
}

/** 주인이 없는 잠금을 치운다. 보호 잠금 안에서 잠금 내용이 처음 읽은 그대로일 때만 지운다. */
function reclaim(lock, mine) {
  const stale = readOwner(lock);
  if (stale === null) return true;
  if (!stale.dead) return false;
  const guard = `${lock}.reclaim`;
  try {
    linkSync(mine, guard);
  } catch (e) {
    if (IN_FLUX.has(e.code)) return false;
    if (e.code !== "EEXIST") throw e;
    if (readOwner(guard)?.dead)
      throw new Error(`저장 잠금을 정리하던 프로세스가 끝나지 않고 멈췄어요. 저장 중인 창이 없으면 ${guard}와 ${
          lock}을 지운 뒤 다시 저장하세요.`);
    return false;
  }
  try {
    const now = readOwner(lock);
    if (now === null) return true;
    if (now.text !== stale.text || !now.dead) return false;
    unlinkSync(lock);
    return true;
  } finally {
    rmSync(guard, {force: true});
  }
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

/** 잠금 파일의 주인. 없으면 null. dead: 주인 프로세스가 없음(내용이 빈 잠금은 10초가 지나야) */
function readOwner(lock) {
  let text, age;
  try {
    text = readFileSync(lock, "utf8");
    age = Date.now() - statSync(lock).mtimeMs;
  } catch (e) {
    if (e.code === "ENOENT") return null;
    if (IN_FLUX.has(e.code)) return {text: null, dead: false};
    throw e;
  }
  const owner = Number(text.trim()) || 0;
  const dead = owner > 0 ? !alive(owner) : text.trim() !== "" || age >= STALE_EMPTY;
  return {text, dead};
}
