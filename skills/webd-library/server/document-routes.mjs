import {existsSync, readFileSync, writeFileSync, mkdtempSync, statSync, rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";

import {bodyDecorWarnings} from "../features/document/body-decor.mjs";
import {shadowedTokens, stripTokenBlock, withTokenBlock} from "../features/tokens/token-block.mjs";
import {ownHtml} from "../features/components/project-components.mjs";
import {withComponentBlock} from "../ui/components.mjs";
import {save, reviewAction} from "../features/document/document-store.mjs";

import {historyTime} from "../ui/version-time.mjs";

/** 인증과 대상 검사를 통과한 문서 요청을 처리한다. @param {object} context @returns {Function} */
export function createDocumentRoutes(
    {lib, workspace, channel, watchers, readJson, json, hashOf, send, readTokens, readComponents, createComponent,
     onComments, agentState}) {
  // 편집기에는 토큰·컴포넌트 블록을 뺀 HTML을 준다. 해시는 파일 원문 기준이다.
  const editable = raw => ownHtml(raw);
  const tokensOf = async raw => {
    const tokens = await readTokens(stripTokenBlock(raw).css);
    return {...tokens, shadowed: shadowedTokens(raw, tokens.css)};
  };
  return async function documentApi(req, res, {action, id, dir, file}) {
    const draftPath = join(dir, ".draft.json");
    if (req.method === "POST" && ["comments", "versions", "guidelines"].includes(action)) {
      const input = await readJson(req);
      const result = reviewAction(lib, id, action, input.action, input);
      if (action === "comments") onComments?.(input.action, result);
      return json(res, 200, result);
    }
    if (req.method === "GET" && action === "") {
      const raw = readFileSync(file, "utf8");
      const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
      let draft = null;
      if (existsSync(draftPath)) {
        try {
          draft = JSON.parse(readFileSync(draftPath, "utf8"));
        } catch {}
      }
      return json(res, 200, {
        meta,
        html: editable(raw),
        hash: hashOf(raw),
        draft,
        document: workspace?.info,
        tokens: await tokensOf(raw),
        components: await readComponents(raw)
      });
    }
    if (req.method === "GET" && action === "tokens") return json(res, 200, await tokensOf(readFileSync(file, "utf8")));
    // 컴포넌트 상태: GET은 저장된 문서, POST {html}은 편집 중인 문서 기준(넣은 인스턴스의 CSS를 미리보기에 붙이려고)
    if (action === "components" && (req.method === "GET" || req.method === "POST")) {
      const body = req.method === "POST" ? await readJson(req) : null;
      if (body && typeof body.html !== "string") return json(res, 400, {error: "html이 없습니다."});
      return json(res, 200, await readComponents(body ? body.html : readFileSync(file, "utf8")));
    }
    // 고른 요소로 마스터 문서를 만든다. 이 문서의 그 요소는 편집기가 인스턴스로 바꾼다(되돌리기 한 칸).
    if (req.method === "POST" && action === "components-create") {
      const body = await readJson(req);
      if (typeof body?.name !== "string" || typeof body?.html !== "string")
        return json(res, 400, {error: "이름과 html이 필요합니다."});
      try {
        const path = await createComponent(body.name, body.html);
        return json(res, 200, {path, components: await readComponents(readFileSync(file, "utf8"))});
      } catch (error) {
        return json(res, error.code === 2 ? 409 : error.code === 3 ? 404 : 400, {error: error.message});
      }
    }
    if (req.method === "GET" && action === "events") {
      const ch = channel(id);
      res.writeHead(
          200,
          {"content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive"});
      res.write(`data: ${JSON.stringify({hash: ch.lastHash, outside: Boolean(workspace?.changed())})}\n\n`);
      if (agentState) res.write(`data: ${JSON.stringify(agentState())}\n\n`);
      ch.clients.add(res);
      req.on("close", () => ch.clients.delete(res));
      return;
    }
    if (req.method === "POST" && action === "save") {
      const body = await readJson(req);
      if (typeof body?.html !== "string" || !/<html[\s>]/i.test(body.html))
        return json(res, 400, {error: "html이 없거나 완성된 문서가 아닙니다."});
      const current = readFileSync(file, "utf8");
      if (!body.force && body.baseHash !== hashOf(current))
        return json(res, 409, {error: "편집을 시작한 뒤 파일이 바뀌었습니다.", hash: hashOf(current)});
      const tmp = mkdtempSync(join(tmpdir(), "webd-edit-"));
      try {
        const p = join(tmp, "component.html");
        const components = await readComponents(body.html);
        writeFileSync(p, withTokenBlock(withComponentBlock(body.html, components.css), (await tokensOf(current)).css));
        const options = {
          file: p,
          id,
          mode: body.mode,
          targetMap: body.baseHash === hashOf(current) ? body.targetMap : null,
          baseHash: body.force ? null : body.baseHash
        };
        const r = workspace ? workspace.saveChanges(options, body.asName) : save(lib, options);
        const saved = r.saved;
        const html = readFileSync(file, "utf8");
        const ch = watchers.get(id);
        if (ch) ch.lastHash = hashOf(html);
        if (existsSync(draftPath)) rmSync(draftPath, {force: true});
        return json(res, 200, {
          ...saved,
          meta: r.meta,
          html: editable(html),
          hash: hashOf(html),
          warnings: bodyDecorWarnings(html),
          tokens: await tokensOf(html),
          components: await readComponents(html)
        });
      } finally {
        rmSync(tmp, {recursive: true, force: true});
      }
    }
    if (req.method === "POST" && action === "reload") {
      workspace?.reload();
      const ch = watchers.get(id);
      if (ch) ch.lastHash = hashOf(readFileSync(file, "utf8"));
      return json(res, 200, {ok: true});
    }
    if (req.method === "POST" && action === "draft") {
      const body = await readJson(req);
      if (body === null) {
        workspace?.draft(null);
        rmSync(draftPath, {force: true});
        return json(res, 200, {ok: true, removed: true});
      }
      if (typeof body !== "object" || !Array.isArray(body.styles))
        return json(res, 400, {error: "styles 배열이 필요합니다."});
      if (body.baseHash && body.baseHash !== hashOf(readFileSync(file, "utf8")))
        return json(res, 409, {error: "이전 버전의 초안입니다."});
      workspace?.draft({...body, id});
      writeFileSync(draftPath, JSON.stringify({...body, id}, null, 2) + "\n");
      return json(res, 200, {ok: true});
    }
    if (req.method === "GET" && action === "history") {
      // 이전 버전 목록(새것부터). 파일 이름은 저장 시각이다.
      const hist = join(dir, "history");
      const {files} = reviewAction(lib, id, "versions", "list");
      return json(
          res, 200, {versions: files.map((f) => ({file: f, at: historyTime(f), bytes: statSync(join(hist, f)).size}))});
    }
    if (req.method === "POST" && action === "restore") {
      // 이전 버전을 새 버전으로 다시 저장한다(지금 파일도 history에 남으므로 되돌릴 수 있다)
      const body = await readJson(req);
      const name = String(body?.file ?? "");
      if (!/^[^\\/]+\.html$/i.test(name) || name.startsWith("."))
        return json(res, 400, {error: "버전 파일 이름이 잘못됐습니다."});
      const p = join(dir, "history", name);
      if (!existsSync(p)) return json(res, 404, {error: "없는 버전입니다."});
      const r = save(lib, {file: p, id});
      workspace?.draft(null);
      const html = readFileSync(file, "utf8");
      const ch = watchers.get(id);
      if (ch) ch.lastHash = hashOf(html);
      if (existsSync(draftPath)) rmSync(draftPath, {force: true});
      return json(res, 200, {
        meta: r.meta,
        html: editable(html),
        hash: hashOf(html),
        restored: name,
        tokens: await tokensOf(html),
        components: await readComponents(html)
      });
    }
    return send(res, 404, "없음");
  };
}
