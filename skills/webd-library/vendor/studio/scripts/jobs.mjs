// jobs.mjs — 오래 걸리는 작업의 기록. 실행은 작업을 시작한 프로세스가 그대로 하고, 상태만 여기에 남긴다.
// 그래서 화면에서 시작한 생성을 CLI(`studio job list`)로 보고, CLI로 시작한 내보내기를 화면 작업 표시줄에서 본다.
//
// 저장소: <WEBD_HOME 또는 ~/.webd>/jobs.sqlite (로그는 같은 폴더 jobs/<id>.log)
//   상태 waiting·running·done·failed·canceled. stale은 저장하지 않고 읽을 때 판정한다
//   (updated_at이 STALE_MS 넘게 멈췄고 그 pid가 죽었으면 — 프로세스가 끝나면서 기록을 남기지 못한 작업).
//   긴 단계 하나가 오래 걸려도 pid가 살아 있으면 running으로 둔다.
//
// 취소는 협조식이다. cancelJob이 cancel_requested를 적고, 실행하는 쪽이 단계마다 job.canceled()를 본다.
// 멈추지 않는 작업을 강제로 끝내는 일은 하지 않는다(같은 머신이라도 pid를 함부로 끊지 않는다).
// 중간에 멈출 자리가 없는 작업(바깥 API 한 번으로 끝나는 이미지 생성 등)은 cancelable: false로 열어 취소 버튼을 보이지 않게 한다.
// 아직 시작하지 않은 waiting 작업은 cancelable과 상관없이 취소할 수 있다(멈출 것이 아직 없다).
// 도중부터 멈출 수 없는 단계(저장 등)에 들어가면 job.hold()로 그때부터 cancelable을 끈다.
//
// 기록 쓰기가 실패해도(저장소 잠김·디스크 꽉 참 등) 작업 자체는 계속한다. 결과가 본체이고 기록은 곁가지라서,
// 저장소 오류가 이미 끝낸 내보내기·생성을 실패로 바꾸지 않게 한다. 사정은 그 작업 로그에 한 줄로 남긴다
// (도구 CLI의 stdout·stderr은 약속된 자리라 건드리지 않는다). 그렇게 끝난 작업은 기록상 stale로 읽힌다.
//
// 동시 실행 한도: 종류(kind)마다 같은 기계에서 함께 도는 수를 settings.json의 jobLimits로 정한다(기본 gen 2·export 1·parts 1).
// 자리가 없으면 startJob이 waiting으로 적고 자리가 날 때까지 기다렸다가 돌려준다. 기다리는 쪽이 그대로 실행하므로
// 작업을 넘겨받는 상주 서버는 없다. 자리 세기는 BEGIN IMMEDIATE 거래 한 번에 하므로 두 프로세스가 같은 자리를 잡지 않는다.
//
// 도구에서 쓰는 법(도구는 studio-link.mjs의 studioModule("scripts/jobs.mjs")로 부른다):
//   const job = await startJob({ tool:"h2a-studio", kind:"export", label:"스프라이트 내보내기", total:4 });
//   try {
//     for (const view of views) {
//       if (job.canceled()) return job.cancel();
//       await runTool(args);
//       job.step(`${view} 완료`);
//     }
//     job.finish({ ids });
//   } catch (e) { job.fail(e); }
import "./quiet.mjs"; // node:sqlite 실험 경고가 도구 CLI의 stderr(JSON만 쓰기로 한 자리)에 섞이지 않게
import {randomBytes} from "node:crypto";
import {appendFileSync, mkdirSync, readFileSync, rmSync, statSync} from "node:fs";
import {join} from "node:path";
import {jobLimit, settingsDir} from "./settings.mjs";

export const STATES = ["waiting", "running", "done", "failed", "canceled"];
const LIVE = ["waiting", "running"];  // 아직 끝나지 않은 상태
export const STALE_MS = 30_000;       // 이만큼 소식이 없고 pid도 죽었으면 끊긴 작업
const LOG_LIMIT = 1024 * 1024;        // 작업 하나의 로그 한도. 넘으면 더 쓰지 않는다
const KEEP = 500;                     // 끝난 작업을 이 개수까지 둔다(새 작업을 시작할 때 정리)
const POLL_MS = 400;                  // 자리가 났는지 다시 보는 간격

const fail = (message, code) => Object.assign(new Error(message), {code});
const now = () => new Date().toISOString();

export const jobsFile = (home = settingsDir()) => join(home, "jobs.sqlite");
export const logFile = (id, home = settingsDir()) => join(home, "jobs", `${id}.log`);

/** 시간 순으로 늘어나는 짧은 ID. 앞부분만으로도 CLI에서 가리킬 수 있다. */
const newId = () => `${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, tool TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL,
  state TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, total INTEGER, step TEXT,
  started_at TEXT NOT NULL, updated_at TEXT NOT NULL, finished_at TEXT,
  pid INTEGER NOT NULL, error TEXT, result TEXT, args TEXT,
  cancel_requested INTEGER NOT NULL DEFAULT 0, cancelable INTEGER NOT NULL DEFAULT 1, retry TEXT);
CREATE INDEX IF NOT EXISTS jobs_updated ON jobs (updated_at DESC);`;

// 먼저 만든 저장소에 없는 열은 열 때 더한다(열을 지우거나 바꾸지는 않는다: 옛 판 CLI도 같은 파일을 그대로 읽는다).
const ADDED = {
  retry: "TEXT"
};

/** 저장소를 열고 스키마를 맞춘다. 반환한 db는 부른 쪽이 닫는다. */
export async function openJobs(home = settingsDir()) {
  const {DatabaseSync} = await import("node:sqlite");
  mkdirSync(home, {recursive: true});
  const db = new DatabaseSync(jobsFile(home));
  // busy_timeout은 libraries.sqlite와 같은 값. 진행률 쓰기는 초에 몇 번뿐이라 기본 저널로 충분하다
  // (WAL은 -wal·-shm 파일을 더 만들고 Windows에서 연결을 닫은 뒤에도 잠시 잡고 있어 쓰지 않는다).
  db.exec("PRAGMA busy_timeout=3000;");
  db.exec(SCHEMA);
  const have = new Set(db.prepare("PRAGMA table_info(jobs)").all().map((c) => c.name));
  for (const [name, type] of Object.entries(ADDED))
    if (!have.has(name)) db.exec(`ALTER TABLE jobs ADD COLUMN ${name} ${type}`);
  return db;
}

const alive = (pid) => {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

/** 저장한 줄을 화면·CLI가 쓰는 모양으로. running인데 소식이 끊기고 pid도 죽었으면 stale. */
function shape(row, at = Date.now()) {
  // 기다리는 작업도 자기 자리를 세는 동안 소식을 적는다. 그 소식이 끊기고 pid도 없으면 끊김으로 읽어 자리를 비운다.
  const stale = LIVE.includes(row.state) && at - Date.parse(row.updated_at) > STALE_MS && !alive(row.pid);
  let result = null;
  try {
    result = row.result ? JSON.parse(row.result) : null;
  } catch {}
  let args = null;
  try {
    args = row.args ? JSON.parse(row.args) : null;
  } catch {}
  let retry = null;
  try {
    retry = row.retry ? JSON.parse(row.retry) : null;
  } catch {}
  return {
    id: row.id,
    tool: row.tool,
    kind: row.kind,
    label: row.label,
    state: stale ? "stale" : row.state,
    done: row.done,
    total: row.total ?? null,
    step: row.step || "",
    startedAt: row.started_at,
    updatedAt: row.updated_at,
    finishedAt: row.finished_at || null,
    canceling: Boolean(row.cancel_requested) && LIVE.includes(row.state) && !stale,
    cancelable: row.cancelable !== 0,
    error: row.error || null,
    result,
    args,
    retry,
  };
}

/** retry는 { tool, args: [문자열…] }만 받는다. 모양이 다르면 저장하지 않는다(재실행할 수 없는 기록보다 없는 편이 낫다). */
function retryValue(retry) {
  if (retry == null) return null;
  const tool = typeof retry.tool === "string" ? retry.tool.trim() : "";
  const args = Array.isArray(retry.args) ? retry.args.map(String) : null;
  if (!tool || !args || !args.length) throw fail("retry는 { tool, args: [...] } 모양이어야 해요.", 1);
  return JSON.stringify({tool, args});
}

const text = (value, name, {max = 200, required = true} = {}) => {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s) {
    if (required) throw fail(`${name}이(가) 필요해요.`, 1);
    return "";
  }
  return s.slice(0, max);
};

/**
 * 작업 하나를 열고 핸들을 돌려준다. 핸들을 끝내지 않은 채 프로세스가 끝나면 그 작업은 stale로 읽힌다.
 *   tool  도구 id(셸 자신은 "studio") · kind  작업 종류(gen·export·parts…) · label  사람이 읽는 이름
 *   total 전체 단계 수(모르면 비움) · args  그때 쓴 값(JSON으로 저장, 사람이 보는 용도)
 *   cancelable  중간에 멈출 자리가 있는지(기본 true). false면 화면이 취소 버튼을 보이지 않고 cancelJob이 거절한다
 *   retry  { tool, args }  이 작업을 그대로 다시 하는 도구 CLI 명령(`studio run <tool> <args…>`). `job retry`가 쓴다.
 *          같은 결과가 다시 나오는 명령만 넣는다. 올린 파일·그때만 있는 임시 경로를 가리키면 넣지 않는다
 */
export async function startJob(
    {tool, kind, label, total = null, args = null, cancelable = true, retry = null, home = settingsDir()} = {}) {
  const retryText = retryValue(retry);  // 연결을 열기 전에 본다(형식이 틀리면 파일을 잡지 않고 멈춘다)
  const db = await openJobs(home);
  const id = newId();
  const at = now();
  const steps = Number.isInteger(total) && total > 0 ? total : null;
  const type = text(kind, "작업 종류");
  db.prepare(
        "INSERT INTO jobs (id,tool,kind,label,state,done,total,step,started_at,updated_at,pid,args,cancelable,retry) VALUES (?,?,?,?,'waiting',0,?,'',?,?,?,?,?,?)")
      .run(
          id, text(tool, "도구"), type, text(label, "작업 이름"), steps, at, at, process.pid,
          args == null ? null : JSON.stringify(args), cancelable ? 1 : 0, retryText);

  let done = 0, closed = false, logged = 0, stopped = false, broken = null;

  /** 로그 한 줄. 파일이 한도를 넘으면 더 쓰지 않는다. */
  const writeLog = (line) => {
    if (logged >= LOG_LIMIT) return;
    const out = `[${now()}] ${String(line).replace(/\s+$/, "")}\n`;
    try {
      mkdirSync(join(home, "jobs"), {recursive: true});
      appendFileSync(logFile(id, home), out, "utf8");
      logged += Buffer.byteLength(out);
    } catch { /* 로그를 못 써도 작업은 계속한다 */
    }
  };
  // 저장소에 적지 못해도 작업은 그대로 진행한다. 처음 한 번만 그 작업 로그에 사정을 남긴다.
  const guard = (fn, back = null) => {
    try {
      return fn();
    } catch (error) {
      if (!broken) {
        broken = error;
        writeLog(`작업 기록을 적지 못했어요: ${error?.message ?? error}`);
      }
      return back;
    }
  };
  guard(() => prune(db, home));

  const touch = (fields = {}) => guard(() => {
    if (closed) return;
    const sets = ["updated_at=?"], values = [now()];
    for (const [k, v] of Object.entries(fields)) {
      sets.push(`${k}=?`);
      values.push(v);
    }
    db.prepare(`UPDATE jobs SET ${sets.join(",")} WHERE id=?`).run(...values, id);
  });
  const close = (state, fields) => {
    if (closed) return null;  // 두 번 끝내려 하면(실패 처리 뒤 finally 등) 아무것도 바꾸지 않는다
    touch({state, finished_at: now(), ...fields});
    const row = guard(() => db.prepare("SELECT * FROM jobs WHERE id=?").get(id));
    closed = true;  // 적지 못했어도 핸들은 닫는다(연결을 쥐고 있지 않게)
    guard(() => db.close());
    return row ? shape(row) : null;
  };

  // 자리가 날 때까지 기다렸다가 running으로 바꾼다. 기다리는 동안 취소를 요청하면 시작하지 않고 취소로 끝낸다.
  const limit = jobLimit(type, home);
  // 자리를 세지 못하면(저장소 오류) 기다리지 않고 바로 시작한다. 기록 문제로 일을 멈추지는 않는다.
  while (!guard(() => claim(db, id, type, limit), true)) {
    if (guard(() => db.prepare("SELECT cancel_requested FROM jobs WHERE id=?").get(id)?.cancel_requested)) {
      stopped = true;
      touch({state: "canceled", finished_at: now()});
      closed = true;  // 더 적을 것이 없다. finish·fail을 불러도 기록을 바꾸지 않는다
      guard(() => db.close());
      break;
    }
    touch();  // 기다리는 중에도 소식을 적어 끊김으로 읽히지 않게 한다
    await new Promise((r) => setTimeout(r, POLL_MS));
  }

  return {
    id,
    /** 단계 하나를 끝냈다고 알린다(done + 1). label을 주면 지금 하는 일로 적는다. */
    step(label = "") {
      done += 1;
      touch({done, step: text(label, "단계", {required: false})});
      return done;
    },
    /** 진행률을 직접 적는다(파일 바이트처럼 단계가 아닌 값). */
    progress(value, label = "") {
      done = Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : done;
      touch({done, step: text(label, "단계", {required: false})});
      return done;
    },
    /** 로그 한 줄. 파일이 한도를 넘으면 더 쓰지 않는다. */
    log(line) {
      if (!closed) writeLog(line);
    },
    /** 취소 요청이 들어왔는지. 단계마다 본다. 기록을 읽지 못하면 false(기록 탓에 일을 멈추지는 않는다). */
    canceled() {
      if (stopped) return true;  // 차례를 기다리다 취소된 작업. 부른 쪽은 시작하지 말아야 한다
      if (closed) return false;
      return Boolean(guard(() => db.prepare("SELECT cancel_requested FROM jobs WHERE id=?").get(id)?.cancel_requested));
    },
    /**
     * 여기부터는 중간에 멈추지 않는다(프로젝트 저장처럼 반쯤 하다 그만두면 안 되는 단계).
     * 기록의 cancelable을 꺼서 화면이 취소 버튼을 거두고 cancelJob이 거절하게 한다.
     * 그 전에 들어온 취소 요청이 있으면 true — 부른 쪽은 그 단계를 시작하지 말고 cancel()로 끝낸다.
     */
    hold() {
      if (stopped) return true;
      if (closed) return false;
      touch({cancelable: 0});
      return Boolean(guard(() => db.prepare("SELECT cancel_requested FROM jobs WHERE id=?").get(id)?.cancel_requested));
    },
    /** 다 끝났다. result는 화면·CLI가 결과를 가리키는 데 쓴다(만든 항목 id 등). */
    finish(result = null) {
      return close("done", {result: result == null ? null : JSON.stringify(result), step: ""});
    },
    /** 실패. 오류 문장만 남기고 스택은 두지 않는다. */
    fail(error) {
      return close("failed", {
        error: text(error?.message ?? error ?? "실패했어요.", "오류", {max: 2000, required: false}) || "실패했어요."
      });
    },
    /** 취소 요청을 받아들여 멈췄다. */
    cancel() {
      return close("canceled", {});
    },
    /** 기록은 running으로 두고 저장소 연결만 닫는다(작업을 끝내지 않은 채 이 프로세스를 떠날 때). 그 작업은 stale로 읽힌다. */
    close() {
      if (!closed) {
        closed = true;
        guard(() => db.close());
      }
    },
  };
}

/**
 * 종류 kind의 자리가 남았으면 이 작업을 running으로 바꾸고 true. 없으면 아무것도 바꾸지 않고 false.
 * 세기와 바꾸기를 거래 하나로 묶어, 같이 기다리던 두 프로세스가 같은 자리를 잡지 못하게 한다.
 * 끊긴(stale) 작업은 자리를 차지하지 않는다 — 기록을 남기지 못하고 끝난 프로세스가 대기열을 영영 막지 않게.
 */
function claim(db, id, kind, limit) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const at = Date.now();
    const live = db.prepare("SELECT * FROM jobs WHERE state='running' AND kind=?")
                     .all(kind)
                     .filter((row) => shape(row, at).state === "running")
                     .length;
    if (live >= limit) {
      db.exec("ROLLBACK");
      return false;
    }
    db.prepare("UPDATE jobs SET state='running', updated_at=? WHERE id=? AND state='waiting'").run(now(), id);
    db.exec("COMMIT");
    return true;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

/** 끝난 작업이 KEEP을 넘으면 오래된 것부터 지운다. 지운 작업의 로그 파일도 같이 지운다(남으면 가리킬 기록이 없는 파일만 쌓인다). */
function prune(db, home) {
  const gone = db.prepare(`SELECT id FROM jobs WHERE state NOT IN ('running','waiting') AND id NOT IN
    (SELECT id FROM jobs WHERE state NOT IN ('running','waiting') ORDER BY updated_at DESC, rowid DESC LIMIT ?)`)
                   .all(KEEP);
  const drop = db.prepare("DELETE FROM jobs WHERE id=?");
  for (const row of gone) {
    drop.run(row.id);
    try {
      rmSync(logFile(row.id, home), {force: true});
    } catch {}
  }
  return gone.length;
}

async function withDb(home, fn) {
  const db = await openJobs(home);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

/** 작업 목록. 새 것부터. state·tool로 좁힌다(state는 stale도 받는다). */
export async function listJobs({home = settingsDir(), state = null, tool = null, limit = 50} = {}) {
  const want = state ? String(state).split(",").map((s) => s.trim()).filter(Boolean) : null;
  if (want && want.some((s) => !STATES.includes(s) && s !== "stale"))
    throw fail(`상태는 ${[...STATES, "stale"].join("·")} 중 하나예요.`, 1);
  // updated_at은 밀리초라 같은 순간에 적힌 작업이 여럿 나온다. 그때는 늦게 만든 것(rowid 큰 것)을 앞에 둬
  // 목록이 "새 것부터"를 지키게 한다(started_at도 같이 동률이라 보조 기준이 못 된다).
  const rows = await withDb(home, (db) => db.prepare("SELECT * FROM jobs ORDER BY updated_at DESC, rowid DESC").all());
  const at = Date.now();
  let jobs = rows.map((r) => shape(r, at));
  if (tool) jobs = jobs.filter((j) => j.tool === tool);
  if (want) jobs = jobs.filter((j) => want.includes(j.state));
  const max = Number.isInteger(limit) && limit > 0 ? limit : 50;
  return jobs.slice(0, max);
}

/** 작업 하나. id는 앞부분만 줘도 되고(한 개만 맞을 때), 없으면 code 3 오류. */
export async function readJob(id, {home = settingsDir()} = {}) {
  const key = text(id, "작업 ID", {max: 64});
  const rows = await withDb(home, (db) => db.prepare("SELECT * FROM jobs WHERE id=? OR id LIKE ?").all(key, `${key}%`));
  if (!rows.length) throw fail(`그런 작업이 없어요: ${key}`, 3);
  const exact = rows.find((r) => r.id === key);
  if (!exact && rows.length > 1) throw fail(`${key}로 시작하는 작업이 ${rows.length}개예요. 전체 ID를 쓰세요.`, 1);
  return shape(exact ?? rows[0]);
}

const read = (id, home) => withDb(home, (db) => {
  const row = db.prepare("SELECT * FROM jobs WHERE id=?").get(id);
  if (!row) throw fail(`그런 작업이 없어요: ${id}`, 3);
  return shape(row);
});

/**
 * 로그를 읽는다. tail 줄만(기본 전체). 로그가 없으면 빈 배열.
 * total은 자르기 전 전체 줄 수다. 이어 보기(--follow)가 "어디까지 봤는지"를 이 값으로 세야
 * tail로 자른 뒤에도 이미 본 줄을 다시 내보내지 않는다.
 */
export async function jobLog(id, {home = settingsDir(), tail = 0} = {}) {
  const job = await readJob(id, {home});
  let lines = [];
  try {
    lines = readFileSync(logFile(job.id, home), "utf8").split("\n").filter(Boolean);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  return {job, lines: tail > 0 ? lines.slice(-tail) : lines, total: lines.length};
}

/** 취소를 요청한다. 실행하는 쪽이 다음 단계에서 본다. 이미 끝난 작업은 그대로 돌려준다. */
export async function cancelJob(id, {home = settingsDir()} = {}) {
  const job = await readJob(id, {home});
  if (job.state === "stale") {
    // 실행하던 프로세스가 없으니 요청을 남겨도 볼 사람이 없다. 바로 취소로 적는다.
    await withDb(
        home,
        (db) =>
            db.prepare(
                  "UPDATE jobs SET state='canceled', finished_at=?, updated_at=? WHERE id=? AND state IN ('running','waiting')")
                .run(now(), now(), job.id));
    return read(job.id, home);
  }
  if (!LIVE.includes(job.state)) return job;
  // 아직 차례를 기다리는 작업은 멈출 것이 없으니 cancelable과 상관없이 받아 준다.
  const refuse = () => fail("중간에 멈출 수 없는 작업이에요. 끝날 때까지 기다려 주세요.", 1);
  if (job.state === "running" && !job.cancelable) throw refuse();
  // 읽은 뒤 실행하는 쪽이 hold()로 취소 불가로 바꿨을 수 있다. 조건을 UPDATE 안에서 다시 봐서 그 사이 요청이 끼지 않게 한다.
  const changed = await withDb(
      home,
      (db) => db.prepare(
                    "UPDATE jobs SET cancel_requested=1, updated_at=? WHERE id=? AND (state='waiting' OR cancelable=1)")
                  .run(now(), job.id)
                  .changes);
  const after = await read(job.id, home);
  if (!changed && after.state === "running" && !after.cancelable) throw refuse();
  return after;
}

/** 끝난 작업 기록과 로그를 지운다. olderThan(밀리초)을 주면 그보다 오래된 것만. 실행 중인 작업은 두고 센다. */
export async function clearJobs({home = settingsDir(), olderThan = 0} = {}) {
  const limit = olderThan > 0 ? Date.now() - olderThan : null;
  const removed = await withDb(home, (db) => {
    const rows = db.prepare("SELECT * FROM jobs WHERE state NOT IN ('running','waiting')").all();
    const stale = db.prepare("SELECT * FROM jobs WHERE state IN ('running','waiting')")
                      .all()
                      .filter((r) => shape(r).state === "stale");
    const gone = [...rows, ...stale].filter((r) => limit === null || Date.parse(r.updated_at) < limit);
    const drop = db.prepare("DELETE FROM jobs WHERE id=?");
    for (const row of gone)
      drop.run(row.id);
    return gone.map((r) => r.id);
  });
  let logs = 0;
  for (const id of removed) {
    try {
      statSync(logFile(id, home));
    } catch {
      continue;
    }
    try {
      rmSync(logFile(id, home), {force: true});
      logs += 1;
    } catch {}
  }
  return {removed: removed.length, logs};
}

/** 사람이 읽는 한 줄: 상태·진행률·이름. CLI 표와 화면 설명이 같은 문장을 쓴다. */
export function jobLine(job) {
  const marks =
      {waiting: "대기 중", running: "진행 중", done: "끝남", failed: "실패", canceled: "취소됨", stale: "끊김"};
  const rate = job.total ? ` ${job.done}/${job.total}` : job.done ? ` ${job.done}` : "";
  const tail = job.canceling ? " (취소 요청)" : job.step ? ` · ${job.step}` : job.error ? ` · ${job.error}` : "";
  return `${job.id}  ${marks[job.state] ?? job.state}${rate}  ${job.tool} ${job.label}${tail}`;
}
