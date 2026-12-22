#!/usr/bin/env node
// channel-server.mjs — WebD 스튜디오 편집기의 코멘트를 Claude Code 세션에 넣고, Claude의 답을 그 코멘트에 다는 MCP 서버(stdio).
// Claude Code 채널(claude/channel)로 띄우면 코멘트가 달리는 즉시 세션에 들어간다. 채널로 띄우지 않아도 코멘트 도구는 쓸 수 있다.
// 홈 서버(home-server.mjs)가 설정 폴더에 남긴 studio-server.json으로 홈을 찾고, 홈이 닫히면 다시 열릴 때까지 기다린다.
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {request} from "node:http";
import {isAbsolute, join, resolve} from "node:path";
import {createInterface} from "node:readline";

import {studioModule} from "./studio-link.mjs";

const SERVER_FILE = "studio-server.json";
const NAME = "webd";
const RETRY_MS = 2000;
const AVOID_PROTOCOL = "2026-07-28";  // 이 판을 맞추면 채널로 등록되지 않는다(Claude Code 채널 문서)
const FALLBACK_PROTOCOL = "2025-06-18";

const INSTRUCTIONS = `WebD 스튜디오 편집기에서 사용자가 코멘트를 달면 <channel source="${NAME}" doc="문서" thread="스레드ID" target="대상" kind="new|followup"> 태그로 들어옵니다.
코멘트에는 터미널 글이 아니라 코멘트 답글로 답합니다. 사용자는 편집기의 코멘트 창에서 답을 봅니다.
1. 먼저 webd_comment_show(doc, thread)로 스레드와 편집용 HTML 파일(editing_file)을 받습니다. 이때 편집기에 "답하는 중"이 표시됩니다.
2. 질문이나 확인 요청이면 webd_comment_reply(doc, thread, text)로 짧게 답합니다.
3. 수정 요청이면 editing_file을 고친 뒤 webd_comment_apply(doc, thread, file, text, base_hash, revision)로 적용합니다. text에는 무엇을 바꿨는지 한두 문장으로 씁니다. 충돌(409)이 나면 show부터 다시 합니다.
답글은 사용자가 쓴 언어로 씁니다. 코멘트를 닫는 것은 사용자 몫이니 닫지 않습니다.`;

const TOOLS = [
  {
    name: "webd_comment_show",
    description: "WebD 코멘트 스레드와 편집용 HTML 파일 경로를 가져옵니다. 답하기 전에 먼저 부릅니다.",
    inputSchema: {
      type: "object",
      properties: {doc: {type: "string", description: "채널 태그의 doc"}, thread: {type: "string", description: "채널 태그의 thread"}},
      required: ["doc", "thread"]
    }
  },
  {
    name: "webd_comment_reply",
    description: "화면을 바꾸지 않고 WebD 코멘트에 답글을 답니다(질문에 대한 답, 확인 요청).",
    inputSchema: {
      type: "object",
      properties: {doc: {type: "string"}, thread: {type: "string"}, text: {type: "string", description: "답글"}},
      required: ["doc", "thread", "text"]
    }
  },
  {
    name: "webd_comment_apply",
    description: "고친 HTML 파일을 WebD 문서에 적용하고 무엇을 바꿨는지 답글로 남깁니다. 열린 편집기가 바로 바뀝니다.",
    inputSchema: {
      type: "object",
      properties: {
        doc: {type: "string"},
        thread: {type: "string"},
        file: {type: "string", description: "고친 HTML 파일(보통 show의 editing_file)"},
        text: {type: "string", description: "바꾼 내용 한두 문장"},
        base_hash: {type: "string", description: "show에서 받은 hash"},
        revision: {type: "number", description: "show에서 받은 thread.revision"}
      },
      required: ["doc", "thread", "file", "text", "base_hash", "revision"]
    }
  },
  {
    name: "webd_comments_list",
    description: "WebD 코멘트를 봅니다. doc을 빼면 지금 열린 문서 목록을 줍니다.",
    inputSchema: {
      type: "object",
      properties: {doc: {type: "string"}, state: {type: "string", enum: ["open", "pending", "waiting", "closed"]}}
    }
  }
];

const {settingsDir} = await studioModule("scripts/settings.mjs");
const home = settingsDir();
const send = message => process.stdout.write(JSON.stringify(message) + "\n");
const log = text => process.stderr.write(`[webd 채널] ${text}\n`);

// ---------- 홈 서버 연결 ----------

function readServer() {
  try {
    const info = JSON.parse(readFileSync(join(home, SERVER_FILE), "utf8"));
    return Number.isInteger(info.port) && typeof info.token === "string" ? info : null;
  } catch {
    return null;
  }
}

function call(path, body) {
  const info = readServer();
  if (!info) return Promise.reject(new Error("WebD 스튜디오가 열려 있지 않습니다. 홈이나 편집기를 연 뒤 다시 하세요."));
  const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
  return new Promise((done, failed) => {
    const req = request({
      host: "127.0.0.1",
      port: info.port,
      path,
      method: data ? "POST" : "GET",
      headers: {"x-webd-token": info.token, ...(data ? {"content-type": "application/json", "content-length": data.length} : {})}
    }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = {error: text};
        }
        if (res.statusCode >= 400) failed(Object.assign(new Error(parsed.error || `HTTP ${res.statusCode}`), {status: res.statusCode}));
        else done(parsed);
      });
    });
    req.on("error", failed);
    req.end(data);
  });
}

let ready = false;
const waiting = [];
function pushComment(event) {
  const where = event.target || "문서 전체";
  const message = {
    jsonrpc: "2.0",
    method: "notifications/claude/channel",
    params: {
      content: `${event.name} · ${where}\n${event.text}`,
      meta: {doc: event.doc, thread: event.thread, target: where, kind: event.kind === "request" ? "followup" : "new"}
    }
  };
  if (ready) send(message);
  else waiting.push(message);
}

let connected = null;
function connect() {
  if (connected) return;
  const info = readServer();
  if (!info) return;
  const key = `${info.port}|${info.token}`;
  const req = request({host: "127.0.0.1", port: info.port, path: "/api/agent/events", headers: {"x-webd-token": info.token}}, res => {
    if (res.statusCode !== 200) {
      res.resume();
      connected = null;
      return;
    }
    log(`홈에 연결했습니다(포트 ${info.port}).`);
    let buffer = "";
    res.setEncoding("utf8");
    res.on("data", chunk => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const line = block.split("\n").find(item => item.startsWith("data: "));
        if (!line) continue;
        try {
          const event = JSON.parse(line.slice(6));
          if (event.type === "comment") pushComment(event);
        } catch {}
      }
    });
    res.on("close", () => {
      if (connected === key) connected = null;
    });
  });
  req.on("error", () => {
    if (connected === key) connected = null;
  });
  connected = key;
  req.end();
}
setInterval(() => {
  // 홈이 다시 열려 주소 파일이 바뀌면 새 홈에 붙는다
  const info = readServer();
  if (connected && (!info || connected !== `${info.port}|${info.token}`)) connected = null;
  connect();
}, RETRY_MS).unref();
connect();

// ---------- 도구 ----------

function editingFile(doc, thread, html) {
  const dir = join(home, "agent");
  mkdirSync(dir, {recursive: true});
  const file = join(dir, `${thread.replace(/[^0-9a-z-]/gi, "")}.html`);
  writeFileSync(file, html);
  return file;
}

const tools = {
  async webd_comment_show({doc, thread}) {
    const data = await call("/api/agent/comments", {doc, action: "show", thread});
    const t = data.thread;
    return {
      doc,
      hash: data.hash,
      editing_file: editingFile(doc, thread, data.editingHtml),
      thread: {
        id: t.id,
        revision: t.revision,
        state: t.state,
        target: t.label,
        text: t.text,
        replies: t.replies.map(({author, text}) => ({author, text}))
      }
    };
  },
  async webd_comment_reply({doc, thread, text}) {
    const data = await call("/api/agent/comments", {doc, action: "reply", thread, text});
    return {state: data.thread.state, revision: data.thread.revision};
  },
  async webd_comment_apply({doc, thread, file, text, base_hash, revision}) {
    const path = isAbsolute(file) ? file : resolve(file);
    const html = readFileSync(path, "utf8");
    const data = await call("/api/agent/comments", {doc, action: "apply", thread, text, html, baseHash: base_hash, revision});
    return {state: data.thread.state, hash: data.hash};
  },
  async webd_comments_list({doc, state}) {
    if (!doc) return call("/api/agent/documents");
    const data = await call("/api/agent/comments", {doc, action: "list", ...(state ? {state} : {})});
    return {
      hash: data.hash,
      threads: data.threads.map(t => ({id: t.id, state: t.state, target: t.label, text: t.text, replies: t.replies.length}))
    };
  }
};

// ---------- MCP(JSON-RPC, 줄 단위) ----------

async function handle(message) {
  const {id, method, params} = message;
  if (method === "notifications/initialized") {
    ready = true;
    for (const item of waiting.splice(0))
      send(item);
    return;
  }
  if (id === undefined) return;  // 그 밖의 알림
  try {
    if (method === "initialize") {
      const asked = params?.protocolVersion;
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: asked && asked !== AVOID_PROTOCOL ? asked : FALLBACK_PROTOCOL,
          capabilities: {experimental: {"claude/channel": {}}, tools: {}},
          serverInfo: {name: NAME, version: "0.1.0"},
          instructions: INSTRUCTIONS
        }
      });
    }
    if (method === "ping") return send({jsonrpc: "2.0", id, result: {}});
    if (method === "tools/list") return send({jsonrpc: "2.0", id, result: {tools: TOOLS}});
    if (method === "tools/call") {
      const tool = tools[params?.name];
      if (!tool) return send({jsonrpc: "2.0", id, error: {code: -32602, message: `없는 도구: ${params?.name}`}});
      try {
        const result = await tool(params.arguments ?? {});
        return send({jsonrpc: "2.0", id, result: {content: [{type: "text", text: JSON.stringify(result, null, 2)}]}});
      } catch (error) {
        return send({jsonrpc: "2.0", id, result: {content: [{type: "text", text: error.message}], isError: true}});
      }
    }
    send({jsonrpc: "2.0", id, error: {code: -32601, message: `지원하지 않는 요청: ${method}`}});
  } catch (error) {
    send({jsonrpc: "2.0", id, error: {code: -32603, message: error.message}});
  }
}

const lines = createInterface({input: process.stdin});
lines.on("line", line => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return send({jsonrpc: "2.0", id: null, error: {code: -32700, message: "JSON이 아닙니다."}});
  }
  handle(message);
});
lines.on("close", () => process.exit(0));
