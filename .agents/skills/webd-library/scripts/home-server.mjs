// home-server.mjs — WebD 스튜디오 홈 서버. 라이브러리의 문서를 가상 폴더별 카드로 보이고, 문서를 누르면 편집기를 연다.
// 127.0.0.1에서만, 토큰(?t=·쿠키·x-webd-token)으로 막는다. 편집기는 문서마다 따로 띄운다(studio-entry.mjs).
import {copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {createServer} from "node:http";
import {basename, dirname, extname, isAbsolute, join, relative, resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";

import {readDocuments} from "../features/document/document-list.mjs";
import {
  addFolder,
  folderOf,
  folderPath,
  followDocument,
  moveDocuments,
  readFolders,
  removeFolder,
  renameFolder
} from "../features/library/library-folders.mjs";
import {fileThumbnail, start as startEditors} from "./studio-entry.mjs";
import {createAgentHub} from "./agent-hub.mjs";
import {blankDocument} from "../features/document/document-session.mjs";
import {kitDir, studioModule, studioSettings} from "./studio-link.mjs";

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), "..", "ui");
const TRASH = ".trash";
/** AI 채널 서버(channel-server.mjs)가 홈을 찾는 파일. 설정 폴더 안에 둔다. */
export const SERVER_FILE = "studio-server.json";
const AGENT_ACTIONS = new Set(["list", "show", "reply", "apply"]);
const fail = (message, code = 1) => Object.assign(new Error(message), {code});
const slashes = path => path.split(sep).join("/");

/**
 * @param {{lib: string, port?: number, token?: string}} options lib: 라이브러리 폴더(표지 파일이 있는 곳)
 * @returns {Promise<{url: string, port: number, token: string, close: () => Promise<void>}>}
 */
export async function startHome({lib, port = 0, token = randomBytes(16).toString("hex")}) {
  const LS = await studioModule("scripts/local-server.mjs");
  const settings = await studioSettings();
  const {freeName, checkFileName} = await studioModule("scripts/file-ops.mjs");
  lib = (await studioModule("scripts/project.mjs")).ensureLibrary(lib);
  const hub = createAgentHub();
  const editors = startEditors({hub});
  const opened = new Map();  // 문서 경로 → {url, session}. 같은 문서는 같은 편집기로 연다
  const thumbs = new Map();  // 문서 경로 → {stamp, png}
  const cookie = "webd_home";

  /** 라이브러리 안 .jwebd 경로로 바꾼다. 밖이거나 없으면 오류 */
  function docPath(rel, {exists = true} = {}) {
    const path = resolve(lib, String(rel ?? ""));
    const back = relative(lib, path);
    if (!back || back.startsWith("..") || isAbsolute(back) || back.split(sep).some(part => part.startsWith(".")) ||
        extname(path).toLowerCase() !== ".jwebd")
      throw fail("라이브러리 안 .jwebd 문서를 지정하세요.");
    if (exists && !existsSync(path)) throw fail(`없는 문서입니다: ${rel}`, 3);
    return path;
  }
  const relOf = path => slashes(relative(lib, path));

  async function library() {
    const {entries, broken} = await readDocuments(lib);
    const folders = readFolders(lib);
    const docs = entries.map(({path, name, kind, category, tags = [], description, createdAt, updatedAt}) => {
      const rel = relOf(path);
      return {rel, name, kind, category, tags, description, createdAt, updatedAt, folder: folderOf(folders, rel)};
    });
    return {name: "WebD 라이브러리", root: lib, folders: folders.folders, docs,
            broken: broken.map(({path, reason}) => ({rel: relOf(path), reason}))};
  }

  async function thumbnail(path) {
    const {mtimeMs, size} = statSync(path), stamp = mtimeMs + ":" + size;
    const hit = thumbs.get(path);
    if (hit?.stamp === stamp) return hit.png;
    const png = await fileThumbnail({path});
    thumbs.set(path, {stamp, png});
    return png;
  }

  /** 새 이름이 같은 폴더에서 겹치지 않는지 보고 파일을 옮긴다 */
  function renameDoc(path, raw) {
    const name = checkFileName(String(raw ?? "").replace(/\.jwebd$/i, ""));
    const target = join(dirname(path), name + ".jwebd");
    if (target.toLowerCase() !== path.toLowerCase() && existsSync(target)) throw fail(`같은 이름이 있습니다: ${name}`);
    renameSync(path, target);
    followDocument(lib, relOf(path), relOf(target));
    closeEditor(path);
    return relOf(target);
  }

  function duplicateDoc(path) {
    const target = freeName(dirname(path), basename(path, ".jwebd") + " 사본", ".jwebd");
    copyFileSync(path, target);
    const folder = folderOf(readFolders(lib), relOf(path));
    if (folder) moveDocuments(lib, [relOf(target)], folder);
    return relOf(target);
  }

  /** 휴지통(<라이브러리>/.trash/<시각>/)으로 옮긴다. 바로 지우지 않는다 */
  function trashDoc(path) {
    const dir = join(lib, TRASH, new Date().toISOString().replace(/[:.]/g, "-"));
    mkdirSync(dir, {recursive: true});
    renameSync(path, join(dir, basename(path)));
    followDocument(lib, relOf(path), null);
    closeEditor(path);
  }

  async function newDoc(raw, folder) {
    const name = checkFileName(String(raw ?? "새 문서").replace(/\.jwebd$/i, "") || "새 문서");
    const target = freeName(lib, name, ".jwebd");
    await blankDocument(target);
    if (folderPath(folder)) moveDocuments(lib, [relOf(target)], folder);
    return relOf(target);
  }

  async function open(path) {
    if (opened.has(path)) return opened.get(path).url;
    const url = await editors.link(path);
    opened.set(path, {url, session: new URL(url).searchParams.get("session")});
    return url;
  }
  /** 옮기거나 지운 문서의 편집기를 닫는다. 예전 경로에 다시 저장하지 않게 한다. */
  function closeEditor(path) {
    const live = opened.get(path);
    if (!live) return;
    opened.delete(path);
    editors.release(live.session).catch(() => {});
  }

  const routes = {
    "folders/add": ({path}) => addFolder(lib, path),
    "folders/rename": ({from, to}) => renameFolder(lib, from, to),
    "folders/remove": ({path}) => removeFolder(lib, path),
    "docs/move": ({rels, folder}) => moveDocuments(lib, (rels ?? []).map(rel => relOf(docPath(rel))), folder),
    "docs/rename": ({rel, name}) => ({rel: renameDoc(docPath(rel), name)}),
    "docs/duplicate": ({rel}) => ({rel: duplicateDoc(docPath(rel))}),
    "docs/remove": ({rels}) => {
      const paths = (rels ?? []).map(rel => docPath(rel));
      for (const path of paths)
        trashDoc(path);
      return {removed: paths.length};
    },
    "docs/new": ({name, folder}) => newDoc(name, folder).then(rel => ({rel})),
    "docs/open": ({rel}) => open(docPath(rel)).then(url => ({url}))
  };

  const server = createServer(async (req, res) => {
    const request = LS.inspectRequest(req, {port: server.address().port, token, cookie, header: "x-webd-token"});
    const {hostOk, authed, sameOrigin, setCookie, parts, url} = request;
    if (!hostOk) return LS.sendText(res, 403, "잘못된 Host");
    try {
      if (req.method === "GET" && parts.length === 0) {
        if (!authed) return LS.sendText(res, 403, "토큰이 없거나 다릅니다. 터미널에 나온 주소로 여세요.");
        const html = readFileSync(join(ASSETS, "home.html"), "utf8")
                         .replace("<html lang=\"ko\">", "<html lang=\"ko\" data-ui-theme=\"" + settings.readSettings().theme + "\">");
        return res.writeHead(200, {"content-type": "text/html; charset=utf-8", "cache-control": "no-store",
                                   ...(setCookie ? {"set-cookie": setCookie} : {})}).end(html);
      }
      if (req.method === "GET" && parts[0] === "kit" && parts.length >= 2)
        return LS.sendInside(res, kitDir(), parts.slice(1).join("/"));
      if (req.method === "GET" && parts[0] === "assets" && parts.length === 2) return LS.sendInside(res, ASSETS, parts[1]);
      if (!authed) return LS.sendText(res, 403, "토큰이 없거나 다릅니다.");
      if (url.pathname === "/preferences/theme") return await LS.serveTheme(req, res, request, settings);
      if (req.method === "GET" && url.pathname === "/api/library") return LS.sendJson(res, 200, await library());
      if (req.method === "GET" && url.pathname === "/api/thumb") {
        const png = await thumbnail(docPath(url.searchParams.get("rel")));
        if (!png) return LS.sendText(res, 404, "썸네일 없음");
        return res.writeHead(200, {"content-type": "image/png", "cache-control": "no-store"}).end(png);
      }
      if (req.method === "GET" && url.pathname === "/api/agent/events") return agentEvents(req, res);
      if (req.method === "GET" && url.pathname === "/api/agent/documents")
        return LS.sendJson(res, 200, {documents: hub.documents()});
      if (req.method === "POST" && url.pathname === "/api/agent/comments") {
        if (!sameOrigin) return LS.sendText(res, 403, "다른 출처");
        const {doc, action, ...input} = (await LS.readJson(req)) ?? {};
        if (!AGENT_ACTIONS.has(action)) throw fail("코멘트 작업은 list/show/reply/apply 중 하나입니다.");
        return LS.sendJson(res, 200, hub.act(String(doc ?? ""), action, input));
      }
      const route = routes[parts.slice(1).join("/")];
      if (req.method === "POST" && parts[0] === "api" && route) {
        if (!sameOrigin) return LS.sendText(res, 403, "다른 출처");
        return LS.sendJson(res, 200, await route((await LS.readJson(req, {limit: 64 * 1024})) ?? {}));
      }
      return LS.sendText(res, 404, "없음");
    } catch (error) {
      const status = {1: 400, 3: 404}[error.code] ?? error.status ?? 500;
      return LS.sendJson(res, status, {error: error.message});
    }
  });

  /** AI 채널 서버가 붙어 코멘트를 받는 SSE */
  function agentEvents(req, res) {
    res.writeHead(200, {"content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive"});
    res.write(`data: ${JSON.stringify({type: "hello", documents: hub.documents()})}\n\n`);
    const off = hub.subscribe(event => res.write(`data: ${JSON.stringify(event)}\n\n`));
    const ping = setInterval(() => res.write(": ping\n\n"), 25000);
    req.on("close", () => {
      off();
      clearInterval(ping);
    });
  }

  const {listenSafe} = await studioModule("scripts/safe-port.mjs");
  const bound = await listenSafe(server, port);
  // 같은 설정 폴더의 AI 채널 서버가 이 홈을 찾도록 주소를 남긴다(토큰이 있으니 내 계정 폴더에만)
  const {settingsDir} = await studioModule("scripts/settings.mjs");
  const serverFile = join(settingsDir(), SERVER_FILE);
  mkdirSync(dirname(serverFile), {recursive: true});
  writeFileSync(serverFile, JSON.stringify({port: bound, token, pid: process.pid, lib}) + "\n", {mode: 0o600});
  return {
    port: bound,
    token,
    url: `http://127.0.0.1:${bound}/?t=${token}`,
    /** 라이브러리 안 문서의 편집기 주소(홈 카드와 같은 세션) @param {string} path */
    openDocument: path => open(docPath(relOf(resolve(path)))),
    close: async () => {
      try {
        if (JSON.parse(readFileSync(serverFile, "utf8")).port === bound) rmSync(serverFile, {force: true});
      } catch {}
      await editors.close();
      await new Promise(done => {
        server.close(() => done());
        server.closeAllConnections?.();
      });
    }
  };
}

