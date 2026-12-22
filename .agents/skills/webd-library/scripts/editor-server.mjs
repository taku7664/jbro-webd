// editor-server.mjs — 문서 하나의 편집 화면을 내주는 로컬 서버. 의존성 없음, Node 18+.
//
// 왜 서버인가: file:// 로 연 페이지는 iframe 안쪽 문서를 만질 수 없고(Chromium에서 contentDocument가 null), 파일도 쓸 수 없다.
// 그래서 127.0.0.1에만 열리는 작은 서버가 편집 화면과 문서를 같은 출처로 내주고, 저장은 작업 사본(document-store.mjs)으로 한다.
// 통합 화면의 문서 탭마다, CLI 명령마다 하나씩 열고 닫는다.
//
// 안전:
//   - 127.0.0.1에만 바인딩하고, Host 머리글이 127.0.0.1:<포트> 또는 localhost:<포트>가 아니면 거절(DNS 리바인딩 차단).
//   - 실행마다 새로 만드는 토큰이 있어야 한다. 주소의 ?t= 로 처음 열면 같은 토큰을 HttpOnly·SameSite=Strict 쿠키로 남긴다.
//     API는 x-webd-token 머리글이나 쿠키로 확인한다.
//   - POST는 Origin이 있으면 같은 서버여야 한다.
//   이 규칙의 검사·응답·파일 내주기는 jbro-studio 공용 scripts/local-server.mjs가 한다.
//
// 경로:
//   GET  /                         → /edit/<id>
//   GET  /edit/<id>                편집 화면
//   GET  /assets/<파일>            편집 화면 코드(ui/ 폴더)
//   GET  /kit/<파일>               공용 테마·UI(jbro-studio 셸의 ui/kit)
//   GET  /tools/tokens/<파일>.mjs  공용 토큰 계산 모듈(브라우저에서 속성별 토큰 타입 등)
//   GET  /lib/<id>/<파일>          문서 파일(미리보기 iframe용, 읽기 전용, 점으로 시작하는 파일 제외)
//   GET  /api/<id>                 { meta, html, hash, draft, document, tokens } html은 토큰 블록을 뺀 원문, hash는 파일 원문 기준
//   GET  /api/<id>/tokens          { css, stored, project, kept, problems, shadowed } 미리보기에 붙일 라이브러리 토큰(features/tokens/token-block.mjs)
//   GET  /api/<id>/token-table     토큰 패널 표 { stamp, modes, rows, problems } (features/tokens/token-edit.mjs). 프로젝트 밖이면 404
//   POST /api/<id>/token-edit      { action: set|add|add-many|delete|rename, stamp, path, … } 토큰 파일 고치기. 그사이 바뀌었으면 409
//   POST /api/<id>/system-build    디자인 시스템 출력(features/system/system-output.mjs)을 <라이브러리>/WebD/system에 쓴다
//   POST /api/<id>/lint-allow      { value } 토큰 밖 값 허용 목록(WebD/tokens/webd.lint.json)에 더하기
//   POST /api/<id>/save            { html, baseHash, force? } → 새 버전 저장(history 유지). 파일이 그새 바뀌었으면 409
//   POST /api/<id>/draft           { …변경 내역 } 또는 null → 초안 쓰기/지우기
//   GET|POST /api/<id>/components  컴포넌트 상태 { css, stored, self, masters, updated, missing } (POST {html}은 편집 중 본문 기준)
//   POST /api/<id>/components-create { name, html } 마스터 문서(WebD/components/<이름>.jwebd)를 만든다 { path, components }
//   GET  /api/<id>/events          SSE. component.html이 바뀌면 { hash }, 라이브러리 토큰 파일이 바뀌면 { tokens: true },
//                                  프로젝트 문서(컴포넌트 마스터)가 바뀌면 { components: true }
//   GET  /api/<id>/history         이전 버전 목록 { versions: [{ file, at, bytes }] } (새것부터)
//   POST /api/<id>/restore         { file } 그 버전을 새 버전으로 다시 저장(지금 파일은 history에 남음)

import {createServer} from "node:http";
import {readFileSync, existsSync, watch} from "node:fs";
import {basename, dirname, extname, isAbsolute, join, relative, resolve, sep} from "node:path";
import {randomBytes} from "node:crypto";
import {fileURLToPath} from "node:url";
import {createDocumentRoutes} from "../server/document-routes.mjs";
import {reviewAction} from "../features/document/document-store.mjs";
import {
  addLintAllow,
  lintAllow,
  loadProjectTokens,
  projectRoot,
  tokenChoices,
  tokenFolder,
  tokenSignature
} from "../features/tokens/project-tokens.mjs";
import {effectiveTokens} from "../features/tokens/token-block.mjs";
import {
  componentSignature,
  createMaster,
  documentComponents,
  ownHtml
} from "../features/components/project-components.mjs";
import {editTokens, tokenTable} from "../features/tokens/token-edit.mjs";
import {buildSystem} from "../features/system/system-output.mjs";
import {revision as hashOf} from "../features/comments/review.mjs";
import {kitDir, studioModule, studioRoot, studioSettings} from "./studio-link.mjs";

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), "..", "ui");

export {hashOf};

/**
 * 작업 사본 하나를 편집하는 서버. 화면 테마와 공용 UI는 셸(jbro-studio) 것을 쓴다.
 * @param {object} options
 * @param {string} options.lib 작업 폴더 @param {string} options.id 그 안의 문서
 * @param {object} [options.workspace] openDocument의 결과. 빼면 작업 폴더에만 저장한다
 * @param {number} [options.port] @param {string} [options.token]
 * @param {object} [options.hub] agent-hub.mjs. 있으면 이 문서의 코멘트를 AI에 넘기고 AI 답글을 받는다
 * @returns {Promise<{url: string, port: number, token: string, close: () => Promise<void>}>}
 * @throws 코드 3: 문서가 없음 · 코드 2: 셸이 없음
 */
export async function startEditor(
    {lib, id: only, port = 0, token = randomBytes(16).toString("hex"), workspace, openOther, hub}) {
  if (!existsSync(join(lib, only, "meta.json")) || !existsSync(join(lib, only, "component.html")))
    throw Object.assign(new Error(`없는 항목: ${only}`), {code: 3});
  const KIT = kitDir({deep: true});
  const TOKEN_TOOLS = join(studioRoot({deep: true}), "tools", "tokens");
  const shellSettings = await studioSettings({deep: true});
  LS ??= await studioModule("scripts/local-server.mjs", {deep: true});
  const themeOf = () => shellSettings.readSettings().theme;
  const watchers = new Map();  // id → { clients:Set, lastHash, watcher, timer }

  function channel(id) {
    let ch = watchers.get(id);
    if (ch) return ch;
    const dir = join(lib, id), file = join(dir, "component.html");
    ch = {clients: new Set(), lastHash: hashOf(readFileSync(file, "utf8")), timer: null};
    ch.watcher = watch(dir, (_ev, name) => {
      if (name && name !== "component.html") return;
      clearTimeout(ch.timer);
      ch.timer = setTimeout(() => {
        let h;
        try {
          h = hashOf(readFileSync(file, "utf8"));
        } catch {
          return;
        }
        if (h === ch.lastHash) return;
        ch.lastHash = h;
        for (const res of ch.clients)
          res.write(`data: ${JSON.stringify({hash: h})}\n\n`);
      }, 150);
    });
    watchers.set(id, ch);
    return ch;
  }
  channel(only);
  // 문서가 속한 프로젝트의 토큰. 프로젝트 밖이면 저장된 블록을 그대로 쓴다.
  const documentPath = workspace?.info?.path ?? null;
  const root = documentPath ? await projectRoot(documentPath) : null;
  const readTokens = async stored => {
    const project = root ? await loadProjectTokens(root) : null;
    return {
      ...effectiveTokens(project, stored),
      list: project ? await tokenChoices(project) : [],
      allow: root ? lintAllow(root) : [],
      project: Boolean(root)
    };
  };
  const readComponents = raw => documentComponents(root, raw);
  const createComponent = (name, html) => {
    if (!root) throw Object.assign(new Error("라이브러리 밖 문서라 컴포넌트를 만들 수 없습니다."), {code: 3});
    return createMaster(root, name, html);
  };
  let tokenStamp = root ? tokenSignature(tokenFolder(root)) : "";
  let componentStamp = root ? componentSignature(root) : "";
  // 다른 작업(AI·다른 창)이 문서 파일이나 라이브러리 토큰을 저장하면 열린 편집기에 알린다
  let reported = null;
  const outside = setInterval(() => {
    const hash = workspace?.changed() ?? null;
    if (hash && hash !== reported)
      for (const res of channel(only).clients)
        res.write(`data: ${JSON.stringify({outside: true})}\n\n`);
    reported = hash;
    const stamp = root ? tokenSignature(tokenFolder(root)) : "";
    if (stamp !== tokenStamp)
      for (const res of channel(only).clients)
        res.write(`data: ${JSON.stringify({tokens: true})}\n\n`);
    tokenStamp = stamp;
    // 다른 문서(컴포넌트 마스터)가 저장되면 인스턴스 갱신 알림과 미리보기 CSS를 다시 맞춘다
    const components = root ? componentSignature(root) : "";
    if (components !== componentStamp)
      for (const res of channel(only).clients)
        res.write(`data: ${JSON.stringify({components: true})}\n\n`);
    componentStamp = components;
  }, 1000);
  outside.unref();
  const ping = setInterval(() => {
    for (const ch of watchers.values())
      for (const res of ch.clients)
        res.write(": ping\n\n");
  }, 25000);

  // AI 코멘트 연결: 편집기 화면에 코멘트 갱신과 "AI가 답하는 중"을 알린다
  const agentWorking = new Set();
  const notify = event => {
    if (event.agent) {
      if (event.agent.working)
        agentWorking.add(event.agent.thread);
      else
        agentWorking.delete(event.agent.thread);
    }
    for (const res of channel(only).clients)
      res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  const docKey = documentPath ? (root ? relative(root, documentPath).split(sep).join("/") : documentPath) : null;
  const detachAgent = hub && docKey ? hub.attach(docKey, {
    name: basename(documentPath, extname(documentPath)),
    act(action, input) {
      const result = reviewAction(lib, only, "comments", action, input);
      if (action !== "show" && action !== "list") notify({comments: true});
      return result;
    },
    notify
  }) : () => {};
  function onComments(action, result) {
    if (["list", "show", "targets", "waiting-count"].includes(action)) return;
    notify({comments: true});
    if ((action === "add" || action === "request") && result?.thread) hub?.userComment(docKey, result.thread, action);
  }
  const agentState = () => ({agent: {working: [...agentWorking], connected: hub?.connected ?? 0}});

  const documentApi = createDocumentRoutes({
    lib, workspace, channel, watchers, readJson, json, hashOf, send, readTokens, readComponents, createComponent,
    onComments, agentState
  });
  const server = createServer(async (req, res) => {
    const addr = server.address(), p = addr.port;
    const g = LS.inspectRequest(req, {port: p, token, cookie: `webd_${p}`, header: "x-webd-token"});
    if (!g.hostOk) return send(res, 403, "잘못된 Host");
    const {url, parts} = g;
    const authed = () => g.authed;
    const sameOrigin = () => g.sameOrigin;
    const htmlPage = (html) => res.writeHead(200, {
                                    "content-type": "text/html; charset=utf-8",
                                    "cache-control": "no-store",
                                    ...(g.setCookie ? {"set-cookie": g.setCookie} : {})
                                  })
                                   .end(html);
    const editorPage = () =>
        htmlPage(readFileSync(join(ASSETS, "editor.html"), "utf8")
                     .replace("<html lang=\"ko\">", "<html lang=\"ko\" data-ui-theme=\"" + themeOf() + "\">"));
    try {
      if (req.method === "GET" && parts.length === 0) {
        res.writeHead(302, {location: `/edit/${encodeURIComponent(only)}${url.search}`, "cache-control": "no-store"})
            .end();
        return;
      }
      if (req.method === "GET" && parts[0] === "edit" && parts.length === 2) {
        if (!authed()) return send(res, 403, "토큰이 없거나 다릅니다. 홈에서 문서를 다시 여세요.");
        if (parts[1] !== only) return send(res, 404, "없는 항목");
        return editorPage();
      }
      if (req.method === "GET" && parts[0] === "assets" && parts.length === 2) return sendInside(res, ASSETS, parts[1]);
      if (req.method === "GET" && parts[0] === "kit" && parts.length === 2) return sendInside(res, KIT, parts[1]);
      // 토큰 계산 중 브라우저에서도 쓰는 순수 모듈(속성별 토큰 타입 scope.mjs 등)
      if (req.method === "GET" && parts[0] === "tools" && parts[1] === "tokens" && parts.length === 3 &&
          parts[2].endsWith(".mjs"))
        return sendInside(res, TOKEN_TOOLS, parts[2]);
      if (req.method === "GET" && parts[0] === "lib" && parts.length >= 3) {
        const id = parts[1];
        if (id !== only) return send(res, 404, "없음");
        const rest = parts.slice(2);
        if (workspace) {
          res.setHeader(
              "Content-Security-Policy",
              "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; sandbox allow-same-origin");
          res.setHeader("X-Content-Type-Options", "nosniff");
        }
        if (rest.some((p) => p.startsWith("."))) return send(res, 404, "없음");
        // 미리보기 문서도 편집기와 같이 토큰·컴포넌트 블록을 뺀다. 둘 다 편집기가 따로 붙인다.
        if (rest.length === 1 && rest[0] === "component.html")
          return res.writeHead(200, {"content-type": "text/html; charset=utf-8", "cache-control": "no-store"})
              .end(ownHtml(readFileSync(join(lib, id, "component.html"), "utf8")));
        return sendInside(res, join(lib, id), rest.join("/"));
      }
      if (url.pathname === "/preferences/theme")
        return await LS.serveTheme(req, res, g, shellSettings, {limit: Infinity, denied: "토큰이 없거나 다릅니다."});
      if (parts[0] === "api" && parts.length >= 2) {
        const id = parts[1];
        if (!authed()) return send(res, 403, "토큰이 없거나 다릅니다.");
        if (id !== only) return send(res, 404, "없음");
        if (req.method === "POST") {
          // 다른 출처 페이지가 보낸 요청은 거절(Origin이 있으면 같은 서버여야 함)
          if (!sameOrigin()) return send(res, 403, "다른 출처");
        }
        const dir = join(lib, id), file = join(dir, "component.html");
        const action = parts[2] ?? "";
        if (action === "open-file") {
          if (req.method !== "POST") return send(res, 405, "허용하지 않는 방법");
          const path = resolve(String((await readJson(req)).path ?? ""));
          const back = relative(root ?? "", path);
          if (!root || !openOther || !back || back.startsWith("..") || isAbsolute(back) ||
              extname(path).toLowerCase() !== ".jwebd" || !existsSync(path))
            return json(res, 404, {error: "라이브러리 안 .jwebd 문서만 열 수 있습니다."});
          return json(res, 200, {url: await openOther(path)});
        }
        if (action === "system-build") {
          if (!root) return json(res, 404, {error: "라이브러리 밖 문서라 디자인 시스템을 만들 수 없습니다."});
          if (req.method !== "POST") return send(res, 405, "허용하지 않는 방법");
          try {
            return json(res, 200, await buildSystem(root));
          } catch (error) {
            return json(res, {2: 422, 3: 404}[error.code] ?? 500, {error: error.message});
          }
        }
        if (action === "token-table" || action === "token-edit" || action === "lint-allow") {
          if (!root) return json(res, 404, {error: "라이브러리 밖 문서라 라이브러리 토큰이 없습니다.", project: false});
          try {
            if (req.method === "GET" && action === "token-table") return json(res, 200, await tokenTable(root));
            if (req.method === "POST" && action === "lint-allow")
              return json(res, 200, {allow: addLintAllow(root, (await readJson(req)).value)});
            if (req.method === "POST" && action === "token-edit")
              return json(res, 200, await editTokens(root, await readJson(req)));
            return send(res, 405, "허용하지 않는 방법");
          } catch (error) {
            const status = {1: 400, 2: 422, 3: 404, 409: 409}[error.code] ?? 500;
            return json(res, status, {error: error.message, stale: error.stale, row: error.row});
          }
        }
        if ([
              "", "events", "comments", "versions", "guidelines", "save", "draft", "history", "restore", "reload",
              "tokens", "components", "components-create"
            ].includes(action))
          return await documentApi(req, res, {action, id, dir, file});
      }
      return send(res, 404, "없음");
    } catch (e) {
      return json(res, e.status ?? (e.code === 1 ? 400 : 500), {error: e.message, conflict: e.conflict});
    }
  });

  return studioModule("scripts/safe-port.mjs")
      .then(({listenSafe}) => listenSafe(server, port))
      .catch((e) => {
        closeWatchers();
        clearInterval(ping);
        throw e;
      })
      .then((p) => {
        const base = `http://127.0.0.1:${p}`;
        return {
          port: p,
          token,
          url: `${base}/edit/${encodeURIComponent(only)}?t=${token}`,
          close: () => new Promise((r) => {
            detachAgent();
            closeWatchers();
            clearInterval(ping);
            clearInterval(outside);
            server.close(() => r());
            server.closeAllConnections?.();
          }),
        };
      });

  function closeWatchers() {
    for (const ch of watchers.values()) {
      ch.watcher.close();
      clearTimeout(ch.timer);
      for (const c of ch.clients)
        c.end();
    }
    watchers.clear();
  }
}

// 응답·파일 내주기·본문 읽기는 jbro-studio 공용 서버 뼈대(scripts/local-server.mjs). 서버를 열 때(startServer) 불러 둔다.
// 본문 크기 한도는 두지 않는다(그림·글꼴을 박은 HTML은 수십 MB도 된다). 내 컴퓨터에서만 열리고 토큰으로 막힌 서버다.
let LS = null;
function send(res, status, text) {
  return LS.sendText(res, status, text);
}
function json(res, status, obj) {
  return LS.sendJson(res, status, obj);
}
function sendInside(res, root, rel) {
  return LS.sendInside(res, root, rel);
}
function readJson(req) {
  return LS.readJson(req);
}
