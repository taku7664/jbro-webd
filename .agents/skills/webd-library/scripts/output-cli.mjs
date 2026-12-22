// 문서(.jwebd)와 폴더를 다루는 CLI 명령. 문서 명령은 (options, session)을 받고 session은 openDocument의 결과다.
import {statSync} from "node:fs";
import {resolve} from "node:path";

import {readDocuments, queryDocuments} from "../features/document/document-list.mjs";
import {fmtDate, out, padWide, usage} from "./cli-common.mjs";

/**
 * 서버를 잠깐 열어 편집기 화면과 같은 API로 일하고 닫는다(화면과 CLI가 같은 코드를 쓰게).
 * fn(call): call(method, path, body)는 JSON 응답을 돌려주고, 실패하면 code(1 또는 3)가 붙은 오류를 던진다.
 */
async function withServer(session, fn) {
  const {startEditor} = await import("./editor-server.mjs");
  const srv = await startEditor({lib: session.lib, id: session.id, workspace: session});
  try {
    const call = async (method, path, body) => {
      const r = await fetch(`http://127.0.0.1:${srv.port}${path}`, {
        method,
        headers: {"x-webd-token": srv.token, "content-type": "application/json"},
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({error: r.statusText}));
      if (!r.ok)
        throw Object.assign(
            new Error(j.error || `실패 (${r.status})`),
            {code: r.status === 404 ? 3 :
                 r.status >= 500    ? 2 :
                                      1});
      return j;
    };
    return await fn(call);
  } finally {
    await srv.close();
  }
}

const apiPath = session => `/api/${encodeURIComponent(session.id)}`;

/** 이전 버전 되살리기: 그 버전을 새 버전으로 다시 저장한다(지금 파일도 history에 남는다). */
async function runRestore(o, session) {
  if (!o.file) throw usage("restore에는 --file <버전 파일 이름>이 필요합니다(versions list <파일.jwebd>로 확인).");
  return withServer(session, async (call) => {
    const r = await call("POST", `${apiPath(session)}/restore`, {file: o.file});
    out(o, {id: session.info.path, restored: r.restored, meta: r.meta, hash: r.hash},
        () => console.log(`되살림: ${session.info.path} ← ${r.restored}`));
    return 0;
  });
}

/** 폴더(프로젝트면 전체) 아래의 .jwebd 문서를 찾아 거른다. */
async function runList(o) {
  const dir = resolve(o._[0] ?? ".");
  if (o._.length > 1) throw usage("list [라이브러리 또는 폴더] 형식입니다.");
  if (!statSync(dir, {throwIfNoEntry: false})?.isDirectory())
    throw Object.assign(new Error(`없는 폴더: ${dir}`), {code: 3});
  const {entries, broken} = await readDocuments(dir);
  const items = queryDocuments(entries, o);
  out(o, {dir, items, broken}, () => {
    for (const e of items)
      console.log(`${padWide(e.name, 32)}${padWide(e.kind ?? "-", 10)}저장 ${fmtDate(e.createdAt)}  수정 ${
          fmtDate(e.updatedAt)}  ${e.path}${e.tags.length ? `  #${e.tags.join(" #")}` : ""}`);
    for (const {path, reason} of broken)
      console.log(`읽지 못함  ${path} — ${reason}`);
    console.log(`문서 ${items.length}개`);
  });
  return 0;
}

export {runList, runRestore};
