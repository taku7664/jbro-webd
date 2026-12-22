// local-server.mjs — 화면 서버(127.0.0.1, 토큰) 공용 뼈대. jbro-studio 서버와 도구 서버(H2A 등)가 같이 쓴다.
// 경로 처리와 응답 문구는 서버마다 두고, 접속 규칙·응답 머리글·파일 내주기·본문 읽기만 여기 둔다.
// 도구는 studio-link.mjs의 studioModule("scripts/local-server.mjs")로 부른다.
//
// 접속 규칙
//   - Host 머리글이 127.0.0.1:<포트>·localhost:<포트>(또는 서버가 더한 주소)가 아니면 거절한다(DNS 리바인딩 차단).
//   - 토큰은 머리글(서버마다 이름이 다름)·?t=·HttpOnly SameSite=Strict 쿠키로 받는다. 비교는 timingSafeEqual.
//   - 바꾸는 요청은 Origin이 있으면 같은 서버여야 한다(sameOrigin).
import {timingSafeEqual} from "node:crypto";
import {existsSync, readFileSync, statSync} from "node:fs";
import {extname, join, normalize, sep} from "node:path";

export const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const BASE_HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};

/** 글자 응답 */
export function sendText(res, status, text, headers = {}) {
  res.writeHead(status, {"content-type": "text/plain; charset=utf-8", ...BASE_HEADERS, ...headers}).end(text);
}

/** JSON 응답 */
export function sendJson(res, status, obj, headers = {}) {
  res.writeHead(status, {"content-type": "application/json; charset=utf-8", ...BASE_HEADERS, ...headers})
      .end(JSON.stringify(obj));
}

/** 파일 하나를 확장자에 맞는 형식으로 내준다. 모르는 확장자는 octet-stream. */
export function sendFile(res, file, headers = {}) {
  res.writeHead(
      200,
      {"content-type": TYPES[extname(file).toLowerCase()] || "application/octet-stream", ...BASE_HEADERS, ...headers});
  res.end(readFileSync(file));
}

/**
 * root 폴더 안의 파일만 내준다. 범위 밖이면 403, 없거나 폴더면 404.
 * types를 주면 그 확장자만 내준다(그 밖은 404).
 */
export function sendInside(res, root, rel, {types} = {}) {
  const base = normalize(root);
  const file = normalize(join(base, rel));
  if (!(file + sep).startsWith(base + sep) || file === base) return sendText(res, 403, "범위 밖");
  if (types && !types[extname(file).toLowerCase()]) return sendText(res, 404, "없음");
  if (!existsSync(file) || !statSync(file).isFile()) return sendText(res, 404, "없음");
  return sendFile(res, file);
}

/**
 * 요청 본문을 JSON으로 읽는다. 빈 본문은 null.
 * limit(바이트)를 넘으면 status 413, JSON이 아니면 status 400 오류. limit이 없으면 한도를 두지 않는다
 * (그때 넘을 수 없는 선은 Node가 한 문자열로 만들 수 있는 길이뿐이라, 그 경우만 413으로 알린다).
 */
export function readJson(req, {limit = Infinity} = {}) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0, done = false;
    const fail = (status, message) => {
      if (!done) {
        done = true;
        reject(Object.assign(new Error(message), {status}));
      }
    };
    req.on("data", (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) {
        fail(413, `요청이 너무 커요(최대 ${Math.round(limit / 1024)}KB).`);
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (done) return;
      let text;
      try {
        text = Buffer.concat(chunks).toString("utf8");
      } catch {
        return fail(
            413, `요청이 너무 커서 읽지 못했어요(${Math.round(size / 1048576)}MB). 박아 넣은 그림·글꼴을 줄이세요.`);
      }
      let value;
      try {
        value = JSON.parse(text || "null");
      } catch {
        return fail(400, "JSON이 아니에요.");
      }
      done = true;
      resolve(value);
    });
    req.on("error", (e) => {
      if (!done) {
        done = true;
        reject(e);
      }
    });
  });
}

/** 경로를 조각으로 나눠 푼다. 풀 수 없는 조각은 "\0"(어느 경로와도 맞지 않음). */
export function pathParts(pathname) {
  return pathname.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return "\0";
    }
  });
}

/** 길이와 내용을 일정한 시간에 비교하는 토큰 검사 함수 */
export function tokenMatcher(token) {
  const want = Buffer.from(String(token));
  return (value) => {
    if (typeof value !== "string") return false;
    const got = Buffer.from(value);
    return got.length === want.length && timingSafeEqual(got, want);
  };
}

/** 쿠키 머리글에서 name의 값 */
export function cookieValue(req, name) {
  return (req.headers.cookie || "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === name)?.[1];
}

/** 토큰을 남기는 Set-Cookie 값(HttpOnly, SameSite=Strict, 경로 /) */
export function tokenCookie(name, token) {
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Strict`;
}

/**
 * 요청 하나의 접속 정보를 본다. 경로 처리 전에 부르고, hostOk가 거짓이면 바로 거절한다.
 *   port      서버 포트(server.address().port)
 *   token     서버 토큰
 *   cookie    쿠키 이름
 *   header    토큰 머리글 이름(소문자, 예: "x-studio-token")
 *   query     ?t=도 토큰으로 받을지(기본 true). false면 fromQuery로만 알 수 있다(첫 화면에서 쿠키를 남길 때)
 *   hosts     127.0.0.1·localhost 말고 받을 "<주소>:<포트>" 목록(같은 와이파이 등)
 * 반환: { hostOk, hosts, url, parts, fromQuery, authed, sameOrigin, setCookie }
 *   setCookie는 ?t=가 맞을 때만 Set-Cookie 머리글 값, 아니면 null.
 */
export function inspectRequest(req, {port, token, cookie, header, query = true, hosts: extra = []}) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`, ...extra];
  const hostOk = hosts.includes(req.headers.host);
  const url = new URL(req.url, `http://${hostOk ? req.headers.host : `127.0.0.1:${port}`}`);
  const same = tokenMatcher(token);
  const fromQuery = same(url.searchParams.get("t"));
  const authed = (header ? same(req.headers[header]) : false) || (query && fromQuery) ||
      (cookie ? same(cookieValue(req, cookie)) : false);
  const origin = req.headers.origin;
  return {
    hostOk,
    hosts,
    url,
    parts: pathParts(url.pathname),
    fromQuery,
    authed,
    sameOrigin: !origin || hosts.some((h) => origin === `http://${h}`),
    setCookie: fromQuery && cookie ? tokenCookie(cookie, token) : null,
  };
}

/** 도구별 서버에서 검사한 요청으로 공용 테마를 조회하거나 저장한다.
 * @param {object} req @param {object} res @param {object} request @param {object} settings
 * @param {{limit?:number, denied?:string}} [options] @returns {Promise<void>}
 */
export async function serveTheme(
    req, res, request, settings, {limit = 64 * 1024, denied = "토큰이 없거나 달라요."} = {}) {
  if (!request.hostOk || !request.authed) return sendText(res, 403, denied);
  if (req.method === "GET") return sendJson(res, 200, {theme: settings.readSettings().theme});
  if (req.method !== "POST") return sendText(res, 405, "지원하지 않는 요청");
  if (!request.sameOrigin) return sendText(res, 403, "다른 출처");
  const body = await readJson(req, {limit});
  return sendJson(res, 200, {theme: settings.writeTheme(body?.theme)});
}
