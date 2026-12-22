// 코멘트 AI 연결: 편집기에서 단 코멘트가 채널 서버(MCP stdio)로 세션에 들어가고, 채널 도구로 단 답글이 편집기에 바로 보인다.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createInterface} from "node:readline";
import {fileURLToPath} from "node:url";

import {startHome} from "../skills/webd-library/scripts/home-server.mjs";
import {blankDocument} from "../skills/webd-library/features/document/document-session.mjs";

const CHANNEL = fileURLToPath(new URL("../skills/webd-library/scripts/channel-server.mjs", import.meta.url));

/** 채널 서버를 띄우고 JSON-RPC 한 줄씩 주고받는다 */
function startChannel(env) {
  const child = spawn(process.execPath, [CHANNEL], {env: {...process.env, ...env}, stdio: ["pipe", "pipe", "pipe"]});
  const pending = new Map(), notes = [], waiters = [];
  let next = 1;
  createInterface({input: child.stdout}).on("line", line => {
    const message = JSON.parse(line);
    if (message.id !== undefined && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    } else {
      notes.push(message);
      for (const wake of waiters.splice(0))
        wake();
    }
  });
  const write = message => child.stdin.write(JSON.stringify(message) + "\n");
  return {
    child,
    notes,
    request(method, params) {
      const id = next++;
      write({jsonrpc: "2.0", id, method, params});
      return new Promise(done => pending.set(id, done));
    },
    notify: method => write({jsonrpc: "2.0", method}),
    async note(predicate, ms = 8000) {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        const found = notes.find(predicate);
        if (found) return found;
        await new Promise(wake => {
          waiters.push(wake);
          setTimeout(wake, 200);
        });
      }
      throw new Error("채널 알림이 오지 않았습니다: " + JSON.stringify(notes));
    }
  };
}

/** 편집기 SSE를 열어 받은 사건을 모은다 */
async function editorEvents(url, token, id) {
  const controller = new AbortController();
  const response = await fetch(new URL(`/api/${encodeURIComponent(id)}/events`, url), {headers: {"x-webd-token": token}, signal: controller.signal});
  const events = [];
  (async () => {
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, {stream: true});
        let end;
        while ((end = buffer.indexOf("\n\n")) >= 0) {
          const line = buffer.slice(0, end).split("\n").find(item => item.startsWith("data: "));
          buffer = buffer.slice(end + 2);
          if (line) events.push(JSON.parse(line.slice(6)));
        }
      }
    } catch {}
  })();
  return {events, stop: () => controller.abort()};
}

async function until(check, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await new Promise(done => setTimeout(done, 100));
  }
  assert.fail("기다린 상태가 되지 않았습니다");
}

test("편집기 코멘트가 채널로 들어가고 채널 답글·적용이 편집기에 바로 보인다", async t => {
  const root = mkdtempSync(join(tmpdir(), "webd-agent-"));
  const before = process.env.WEBD_HOME;
  process.env.WEBD_HOME = join(root, "home");
  const lib = join(root, "라이브러리");
  const home = await startHome({lib});
  const channel = startChannel({WEBD_HOME: process.env.WEBD_HOME});
  t.after(async () => {
    channel.child.kill();
    await home.close();
    if (before === undefined) delete process.env.WEBD_HOME;
    else process.env.WEBD_HOME = before;
    rmSync(root, {recursive: true, force: true});
  });
  assert.ok(existsSync(join(process.env.WEBD_HOME, "studio-server.json")), "홈이 주소 파일을 남긴다");

  const init = await channel.request("initialize", {protocolVersion: "2025-06-18", capabilities: {}, clientInfo: {name: "test", version: "0"}});
  assert.deepEqual(init.result.capabilities.experimental, {"claude/channel": {}});
  assert.match(init.result.instructions, /webd_comment_show/);
  channel.notify("notifications/initialized");
  const tools = await channel.request("tools/list", {});
  assert.deepEqual(tools.result.tools.map(tool => tool.name).sort(),
      ["webd_comment_apply", "webd_comment_reply", "webd_comment_show", "webd_comments_list"]);

  await blankDocument(join(lib, "카드.jwebd"));
  const editorUrl = new URL(await home.openDocument(join(lib, "카드.jwebd")));
  const token = editorUrl.searchParams.get("t"), id = decodeURIComponent(editorUrl.pathname.split("/").pop());
  const api = async (body, status = 200) => {
    const r = await fetch(new URL(`/api/${encodeURIComponent(id)}/comments`, editorUrl), {
      method: "POST", headers: {"x-webd-token": token, "content-type": "application/json"}, body: JSON.stringify(body)
    });
    const data = await r.json();
    assert.equal(r.status, status, JSON.stringify(data));
    return data;
  };
  const sse = await editorEvents(editorUrl, token, id);
  t.after(() => sse.stop());
  const tool = async (name, args) => {
    const response = await channel.request("tools/call", {name, arguments: args});
    assert.ok(!response.result.isError, response.result.content[0].text);
    return JSON.parse(response.result.content[0].text);
  };
  const deadline = Date.now() + 8000;
  let listed;
  while (Date.now() < deadline) {
    listed = await tool("webd_comments_list", {});
    if (listed.documents?.length) break;
    await new Promise(done => setTimeout(done, 200));
  }
  assert.deepEqual(listed.documents, [{doc: "카드.jwebd", name: "카드"}]);
  // 채널 서버는 2초 간격으로 홈을 찾아 SSE를 연다. 목록 호출과 별개라 잠깐 더 기다린다
  await new Promise(done => setTimeout(done, 2500));

  const {thread} = await api({action: "add", scope: "document", text: "제목을 더 크게 해 주세요"});
  const note = await channel.note(m => m.method === "notifications/claude/channel");
  assert.equal(note.params.meta.doc, "카드.jwebd");
  assert.equal(note.params.meta.thread, thread.id);
  assert.equal(note.params.meta.kind, "new");
  assert.match(note.params.content, /제목을 더 크게/);
  await until(() => sse.events.some(event => event.comments));

  const shown = await tool("webd_comment_show", {doc: "카드.jwebd", thread: thread.id});
  assert.ok(existsSync(shown.editing_file));
  await until(() => sse.events.some(event => event.agent?.thread === thread.id && event.agent.working === true));

  await tool("webd_comment_reply", {doc: "카드.jwebd", thread: thread.id, text: "어느 제목인지 알려 주세요."});
  await until(() => sse.events.some(event => event.agent?.thread === thread.id && event.agent.working === false));
  const after = await api({action: "list"});
  assert.equal(after.threads[0].state, "waiting");
  assert.deepEqual(after.threads[0].replies.map(r => [r.author, r.text, r.changed]), [["ai", "어느 제목인지 알려 주세요.", undefined]]);
  // 화면을 바꾸지 않은 답글도 show로 다시 읽을 수 있다
  const again = await api({action: "show", thread: thread.id});
  assert.equal(again.thread.replies[0].text, "어느 제목인지 알려 주세요.");

  // 이어서 요청하면 followup으로 다시 들어오고, 적용하면 문서가 바뀐다
  await api({action: "request", thread: thread.id, text: "맨 위 제목이요"});
  await channel.note(m => m.method === "notifications/claude/channel" && m.params.meta.kind === "followup");
  const fresh = await tool("webd_comment_show", {doc: "카드.jwebd", thread: thread.id});
  const html = readFileSync(fresh.editing_file, "utf8").replace("</body>", "<h1>큰 제목</h1></body>");
  writeFileSync(fresh.editing_file, html);
  await tool("webd_comment_apply", {
    doc: "카드.jwebd", thread: thread.id, file: fresh.editing_file, text: "제목을 넣었습니다.",
    base_hash: fresh.hash, revision: fresh.thread.revision
  });
  const applied = await api({action: "list"});
  assert.equal(applied.threads[0].replies.at(-1).changed, true);
  await until(() => sse.events.some(event => event.hash && event.hash === applied.hash));

  // 열린 편집기가 없는 문서는 거절한다
  const missing = await channel.request("tools/call", {name: "webd_comment_reply", arguments: {doc: "없음.jwebd", thread: "x", text: "a"}});
  assert.equal(missing.result.isError, true);
});
