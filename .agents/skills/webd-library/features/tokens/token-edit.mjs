// token-edit.mjs — 라이브러리 토큰 표(모드별 값·쓰는 곳)와 토큰 고치기. 편집기 토큰 패널과 CLI tokens가 함께 쓴다.
// 쓰는 곳: 프로젝트 .jwebd 문서의 var(--이름) 수 + 다른 토큰의 별칭 수.
// 고칠 때는 토큰 폴더 서명(stamp)이 읽은 때와 같아야 한다. 다르면 409로 거절하고 다시 읽게 한다.
import {randomUUID} from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from "node:fs";
import {tmpdir} from "node:os";
import {basename, dirname, join, relative} from "node:path";
import {documentPaths} from "../document/document-list.mjs";
import {save} from "../document/document-store.mjs";
import {withDocument} from "../../scripts/document-cli.mjs";
import {studioModule} from "../../scripts/studio-link.mjs";
import {loadProjectTokens, tokenFolder, tokenSignature} from "./project-tokens.mjs";
import {layerCss, stripTokenBlock, withTokenBlock} from "./token-block.mjs";

const fail = (message, code, extra = {}) => Object.assign(new Error(message), {code, ...extra});
const CONFLICT = 409;
// 토큰 파일이 없는 프로젝트에서 토큰을 뽑으면 이 파일을 만든다(리졸버가 없으면 폴더의 토큰 파일을 모두 읽는다).
const EXTRACTED_FILE = "extracted.tokens.json";
const VAR = /var\(\s*(--[\w-]+)/g;
/** 모든 모드가 함께 읽는 파일인지(모드가 하나면 거짓) */
const isShared = (modes, file) => modes.length > 1 && modes.every(mode => mode.files.includes(file));
const varPattern = name => new RegExp(`(var\\(\\s*)${name.replace(/[-]/g, "\\-")}(?![\\w-])`, "g");

async function tools() {
  const [css, edit, dtcg] = await Promise.all(
      ["tools/tokens/css.mjs", "tools/tokens/edit.mjs", "tools/tokens/dtcg.mjs"].map(path => studioModule(path)));
  return {...css, ...edit, ...dtcg};
}

/** 프로젝트 문서마다 토큰 블록을 뺀 HTML을 읽는다. @returns {Promise<{path: string, html: string}[]>} */
async function readDocuments(root) {
  const docs = [];
  for (const path of documentPaths(root))
    docs.push({
      path,
      html: await withDocument({_: [path]}, {save: false}, (_, session) => readFileSync(session.file, "utf8"))
    });
  return docs;
}

function documentUses(docs) {
  const uses = new Map();
  for (const {path, html} of docs)
    for (const [, name] of stripTokenBlock(html).html.matchAll(VAR)) {
      const entry = uses.get(name) ?? new Map();
      entry.set(path, (entry.get(path) ?? 0) + 1);
      uses.set(name, entry);
    }
  return uses;
}

/**
 * 토큰 패널에 그릴 표. 행은 토큰, 칸은 모드.
 * @param {string} root 프로젝트 폴더
 * @returns {Promise<{root: string, folder: string, stamp: string, modes: string[], rows: object[], problems: object[],
 *   files: string[]}>}
 */
export async function tokenTable(root) {
  const project = await loadProjectTokens(root);
  const {cssName, cssValue, formatInput} = await tools();
  const uses = documentUses(await readDocuments(root));
  const rows = new Map();
  for (const mode of project.modes)
    for (const token of mode.tokens.values()) {
      const row = rows.get(token.path) ?? {
        path: token.path,
        name: cssName(token.path),
        type: token.type,
        description: token.description ?? "",
        values: {},
        aliases: 0
      };
      row.values[mode.name] = {
        text: formatInput(token.type, token.raw),
        aliasOf: token.aliasOf,
        css: token.value === null ? null : cssValue(token.type, token.value),
        problems: token.problems,
        source: token.source,
        shared: isShared(project.modes, token.source),
      };
      rows.set(token.path, row);
    }
  for (const row of rows.values()) {
    row.aliases =
        [...rows.values()].filter(other => Object.values(other.values).some(v => v.aliasOf === row.path)).length;
    const documents = uses.get(row.name) ?? new Map();
    row.documents = [...documents].map(([path, count]) => ({path: relative(root, path), count}));
    row.uses = row.aliases + [...documents.values()].reduce((sum, count) => sum + count, 0);
  }
  return {
    root: project.root,
    folder: project.folder,
    stamp: tokenSignature(project.folder),
    modes: project.modes.map(mode => mode.name),
    rows: [...rows.values()].sort((a, b) => a.path.localeCompare(b.path, "en", {numeric: true})),
    problems: project.problems,
    files: project.files.map(file => basename(file)),
  };
}

/**
 * 빈 토큰 폴더에 시작 토큰 파일을 쓴다. 이미 토큰 파일이 있으면 덮어쓰지 않는다.
 * @param {string} root 프로젝트 폴더 @param {{seed?: string|number, chroma?: string}} [options]
 * @returns {Promise<{root: string, folder: string, files: string[], stamp: string}>} @throws {Error} code 2 이미 있음
 */
export async function initTokens(root, {seed, chroma} = {}) {
  const folder = tokenFolder(root);
  if (existsSync(folder) && readdirSync(folder).some(name => /\.(tokens|resolver)\.json$/i.test(name)))
    throw fail(`이미 토큰 파일이 있습니다: ${folder}`, 2);
  const {starterTokens} = await studioModule("tools/tokens/starter.mjs");
  const files = starterTokens({seed, chroma});
  mkdirSync(folder, {recursive: true});
  for (const [name, doc] of Object.entries(files))
    writeFileSync(join(folder, name), JSON.stringify(doc, null, 2) + "\n");
  return {root, folder, files: Object.keys(files), stamp: tokenSignature(folder)};
}

/** 같은 폴더의 임시 파일에 쓴 뒤 바꿔 끼운다. 쓰다 실패해도 원본이 남는다. */
function replaceFile(file, bytes) {
  const temporary = join(dirname(file), `.${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, bytes);
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, {force: true});
  }
}

/**
 * 토큰 파일들을 고쳐 쓰고 다시 해석해 본다. 새 문제가 생기면 원래 바이트로 되돌리고 그 문제를 던진다.
 * 파일마다 처음 읽은 바이트(originals)와 지금 파일이 같을 때만 쓴다. 그사이 다른 창이 저장했으면 충돌로 멈춘다.
 * 되돌릴 때도 이 작업이 쓴 바이트가 그대로 있는 파일만 돌린다(그 뒤 다른 곳에서 바꾼 파일은 둔다).
 * 비교와 교체는 공용 파일 잠금 안에서 한다. CLI와 편집기가 다른 프로세스에서 같은 파일을 동시에 써도 둘 다 통과하지 않는다.
 * @param {Map<string, Buffer>} originals 파일 이름 → 고칠 내용을 읽을 때의 바이트
 * @returns {Promise<() => string[]>} 나중에 되돌리는 함수(이름 바꾸기에서 문서 저장이 실패할 때 씀). 되돌리지 못한 파일 경로
 */
async function writeFiles(folder, changes, check, originals) {
  const {withFileLock} = await studioModule("tools/lock/file-lock.mjs");
  // 잠금 안에서 지금 바이트가 expected일 때만 bytes로 바꾼다. 다른 프로세스가 잠금을 잡고 있으면 충돌로 본다.
  const swap = (file, expected, bytes) => {
    try {
      return withFileLock(file, () => {
        if (!readFileSync(file).equals(expected)) return false;
        replaceFile(file, bytes);
        return true;
      });
    } catch (error) {
      if (error.code === "BUSY")
        throw fail("다른 곳에서 토큰 파일을 저장하는 중입니다. 잠시 뒤 다시 고치세요.", CONFLICT);
      throw error;
    }
  };
  const written = new Map();
  const restore = () => {
    const left = [];
    for (const [file, {before, after}] of written)
      try {
        if (!swap(file, after, before)) left.push(file);
      } catch {
        left.push(file);
      }
    return left;
  };
  try {
    for (const [name, doc] of changes) {
      const file = join(folder, name), before = originals.get(name);
      const after = Buffer.from(JSON.stringify(doc, null, 2) + "\n");
      if (!swap(file, before, after))
        throw fail("토큰 파일이 그사이 바뀌었습니다. 다시 읽은 뒤 고치세요.", CONFLICT, {stale: true});
      written.set(file, {before, after});
    }
  } catch (error) {
    restore();
    throw error;
  }
  const problem = await check();
  if (!problem) return restore;
  restore();
  throw problem;
}

/** 이름 바꾸기에서 이미 저장한 문서를 원래 바이트로 되돌린다. 그사이 다른 곳에서 바뀐 문서는 건드리지 않는다.
 * @returns {Promise<string[]>} 되돌리지 못한 문서 경로 */
async function restoreDocuments(written) {
  const [{writeDocument}, {digest}] =
      await Promise.all(["tools/store/document-file.mjs", "tools/store/formats.mjs"].map(path => studioModule(path)));
  const failed = [];
  for (const {file, original, saved} of written)
    try {
      writeDocument(file, original, {expected: saved});
    } catch {
      failed.push(file);
    }
  return failed;
}

/**
 * 토큰을 고친다.
 * @param {string} root 프로젝트 폴더
 * @param {{action: "init"|"set"|"add"|"add-many"|"delete"|"rename", stamp: string, path: string, mode?: string,
 *   text?: string, type?: string, to?: string, dryRun?: boolean, tokens?: {path: string, type: string, text: string}[]}} request
 *   add-many: 여러 토큰을 한 번에 더한다(토큰 뽑기). 토큰 파일이 없으면 extracted.tokens.json을 만든다.
 * @param {{afterPrepare?: () => unknown}} [hooks] afterPrepare: 이름 바꾸기에서 문서를 준비한 뒤·쓰기 전에 부른다(검사용)
 * @returns {Promise<object>} 바꾼 파일·문서 목록(dryRun이면 바꿀 목록)
 * @throws {Error} code 1 잘못된 값, 3 없는 토큰·모드, 409 토큰 파일이 그사이 바뀜·쓰는 곳 있음,
 *   2 이름 바꾸기 중 문서가 준비 뒤 다른 곳에서 저장됨(되돌림)
 */
export async function editTokens(root, request, {afterPrepare} = {}) {
  const {action, path} = request;
  const folder = tokenFolder(root);
  if (action === "init") return initTokens(root, request);
  if (request.stamp !== tokenSignature(folder))
    throw fail("토큰 파일이 그사이 바뀌었습니다. 다시 읽은 뒤 고치세요.", CONFLICT, {stale: true});
  if (action === "add-many" && !(await loadProjectTokens(root)).files.length) {
    mkdirSync(folder, {recursive: true});
    try {
      writeFileSync(join(folder, EXTRACTED_FILE), "{}\n", {flag: "wx"});
    } catch (error) {
      if (error.code === "EEXIST")
        throw fail("토큰 파일이 그사이 바뀌었습니다. 다시 읽은 뒤 고치세요.", CONFLICT, {stale: true});
      throw error;
    }
  }
  const project = await loadProjectTokens(root);
  if (project.problems.some(problem => !problem.path))
    throw fail("토큰 파일을 읽지 못해 고칠 수 없습니다. tokens check로 확인하세요.", 2);
  const {parseInput, setToken, removeToken, moveToken, replaceAliases, findToken, validPath, cssName} = await tools();
  // 경로가 달라도 CSS 변수 이름이 같으면(`a.b-c`와 `a-b.c`) 한쪽 값이 사라지므로 쓰기 전에 막는다.
  const nameTaken = target => project.modes.flatMap(m => [...m.tokens.keys()])
                                  .find(other => other !== path && cssName(other) === cssName(target));
  // 고칠 내용과 쓰기 직전 비교에 같은 바이트를 쓴다(읽은 뒤 다른 창이 저장한 토큰을 덮지 않게).
  const originals = new Map(project.files.map(file => [basename(file), readFileSync(file)]));
  const docs = new Map([...originals].map(([name, bytes]) => [name, JSON.parse(bytes.toString("utf8"))]));
  const tokenIn = mode => mode.tokens.get(path);
  const known = project.modes.some(tokenIn);
  const newProblem = async target => {
    const after = await loadProjectTokens(root);
    for (const mode of after.modes) {
      const token = mode.tokens.get(target);
      const issue = token?.problems.find(
          p => ["cycle", "type-mismatch", "missing-ref", "bad-value", "bad-name"].includes(p.code));
      if (issue) return fail(`${target}: ${issue.message}`, 1);
    }
    return null;
  };

  if (action === "set") {
    const mode = project.modes.find(m => m.name === (request.mode ?? project.modes[0]?.name));
    if (!mode) throw fail(`${request.mode} 모드가 없습니다.`, 3);
    const token = tokenIn(mode);
    if (!token) throw fail(`${path} 토큰이 없습니다.`, 3);
    const value = parseInput(token.type, request.text);
    // 모든 모드가 함께 읽는 파일의 토큰은 기본 모드에서 바꾸면 그 파일을 고친다(다른 모드도 따라감).
    // 다른 모드에서 바꾸면 그 파일보다 뒤에 읽히는 그 모드만의 파일에 덮어쓰기로 넣어 기본 모드 값을 지킨다.
    const onlyIn = name => project.modes.every(m => m === mode || !m.files.includes(name));
    const shared = isShared(project.modes, token.source);
    const after = mode.files.slice(mode.files.indexOf(token.source) + 1);
    const target = !shared || mode === project.modes[0] ? token.source : after.find(onlyIn);
    if (!target)
      throw fail(`${mode.name} 모드만의 토큰 파일이 ${token.source} 뒤에 없어 이 모드 값만 바꿀 수 없습니다.`, 1);
    setToken(docs.get(target), path, value, token.type);
    await writeFiles(folder, [[target, docs.get(target)]], () => newProblem(path), originals);
    return {action, path, mode: mode.name, file: target, stamp: tokenSignature(folder)};
  }

  if (action === "add") {
    if (known) throw fail(`${path} 토큰이 이미 있습니다.`, 1);
    if (!validPath(path)) throw fail(`토큰 이름으로 쓸 수 없습니다: ${path}`, 1);
    if (nameTaken(path)) throw fail(`${cssName(path)} 이름을 ${nameTaken(path)} 토큰이 이미 씁니다.`, 1);
    if (!request.type) throw fail("새 토큰의 타입을 정하세요.", 1);
    const value = parseInput(request.type, request.text);
    // 같은 첫 그룹의 토큰이 있는 파일, 없으면 모든 모드가 함께 읽는 첫 파일에 넣는다.
    const head = path.split(".")[0] + ".";
    const sibling = project.modes.flatMap(m => [...m.tokens.values()]).find(t => t.path.startsWith(head));
    const common = project.modes[0]?.files.find(name => project.modes.every(m => m.files.includes(name)));
    const target = sibling?.source ?? common ?? project.modes[0]?.files[0];
    if (!target) throw fail("토큰 파일이 없습니다. tokens init으로 먼저 만드세요.", 3);
    setToken(docs.get(target), path, value, request.type);
    await writeFiles(folder, [[target, docs.get(target)]], () => newProblem(path), originals);
    return {action, path, file: target, stamp: tokenSignature(folder)};
  }

  if (action === "add-many") {
    const list = Array.isArray(request.tokens) ? request.tokens : [];
    if (!list.length) throw fail("더할 토큰이 없습니다.", 1);
    const all = project.modes.flatMap(m => [...m.tokens.values()]);
    const names = new Map(all.map(t => [cssName(t.path), t.path]));
    const common = project.modes[0]?.files.find(name => project.modes.every(m => m.files.includes(name)));
    const touched = new Set();
    for (const item of list) {
      if (!validPath(item.path)) throw fail(`토큰 이름으로 쓸 수 없습니다: ${item.path}`, 1);
      if (names.has(cssName(item.path)))
        throw fail(`${cssName(item.path)} 이름을 ${names.get(cssName(item.path))} 토큰이 이미 씁니다.`, 1);
      if (!item.type) throw fail(`${item.path}: 타입을 정하세요.`, 1);
      const value = parseInput(item.type, item.text);
      const head = item.path.split(".")[0] + ".";
      const target = all.find(t => t.path.startsWith(head))?.source ?? common ?? project.modes[0]?.files[0];
      if (!target) throw fail("토큰 파일이 없습니다. tokens init으로 먼저 만드세요.", 3);
      setToken(docs.get(target), item.path, value, item.type);
      names.set(cssName(item.path), item.path);
      touched.add(target);
    }
    const check = async () => {
      for (const item of list) {
        const issue = await newProblem(item.path);
        if (issue) return issue;
      }
      return null;
    };
    await writeFiles(folder, [...touched].map(name => [name, docs.get(name)]), check, originals);
    return {action, paths: list.map(item => item.path), files: [...touched], stamp: tokenSignature(folder)};
  }

  if (!known) throw fail(`${path} 토큰이 없습니다.`, 3);
  const table = await tokenTable(root);
  const row = table.rows.find(r => r.path === path);

  if (action === "delete") {
    if (row.uses) throw fail(`${path}를 쓰는 곳이 ${row.uses}곳 있어 지우지 않았습니다.`, CONFLICT, {row});
    const changed = [...docs].filter(([, doc]) => removeToken(doc, path));
    await writeFiles(folder, changed, async () => null, originals);
    return {action, path, files: changed.map(([name]) => name), stamp: tokenSignature(folder)};
  }

  if (action === "rename") {
    const to = request.to;
    if (!validPath(to)) throw fail(`토큰 이름으로 쓸 수 없습니다: ${to}`, 1);
    if (table.rows.some(r => r.path === to)) throw fail(`${to} 토큰이 이미 있습니다.`, 1);
    if (nameTaken(to)) throw fail(`${cssName(to)} 이름을 ${nameTaken(to)} 토큰이 이미 씁니다.`, 1);
    const files = [...docs].filter(([, doc]) => findToken(doc, path) || replaceAliases(doc, path, null));
    const documents = row.documents.map(d => d.path);
    if (request.dryRun) return {action, path, to, dryRun: true, files: files.map(([name]) => name), documents};
    // 문서마다 바꿀 HTML과 원래 바이트를 먼저 준비한다. 읽지 못하는 문서가 있으면 아무것도 쓰지 않는다.
    const pattern = varPattern(cssName(path));
    const prepared = [];
    for (const name of documents) {
      const file = join(root, name);
      const original = readFileSync(file);
      const html = await withDocument(
          {_: [file]}, {save: false},
          (_, session) =>
              stripTokenBlock(readFileSync(session.file, "utf8")).html.replace(pattern, `$1${cssName(to)}`));
      prepared.push({file, original, html});
    }
    await afterPrepare?.();
    for (const [, doc] of files) {
      moveToken(doc, path, to);
      replaceAliases(doc, path, to);
    }
    const restoreTokens = await writeFiles(folder, files, () => newProblem(to), originals);
    const block = layerCss((await loadProjectTokens(root)).css);
    const {digest} = await studioModule("tools/store/formats.mjs");
    const written = [];
    let current;
    try {
      for (current of prepared) {
        await withDocument({_: [current.file]}, {}, async (_, session) => {
          // 세션은 연 때의 파일을 기준으로 저장하므로, 준비한 뒤 다른 창에서 저장한 문서라면 준비한 HTML이 그 저장을
          // 덮는다. 준비 때 바이트와 다르면 쓰지 않고 충돌로 멈춘다(앞서 저장한 문서와 토큰은 아래에서 되돌린다).
          if (!readFileSync(current.file).equals(current.original))
            throw fail("준비한 뒤 다른 곳에서 문서를 저장했습니다. 다시 실행하세요.", 2, {status: 409});
          const dir = mkdtempSync(join(tmpdir(), "webd-rename-"));
          try {
            writeFileSync(join(dir, "component.html"), withTokenBlock(current.html, block));
            save(session.lib, {id: session.id, file: join(dir, "component.html")});
          } finally {
            rmSync(dir, {recursive: true, force: true});
          }
        });
        written.push({...current, saved: digest(readFileSync(current.file))});
      }
    } catch (error) {
      // 토큰 파일과 이미 저장한 문서를 원래대로 돌려 프로젝트가 옛 이름과 새 이름으로 갈리지 않게 한다.
      const left = [...restoreTokens(), ...(await restoreDocuments(written))];
      error.message = `${relative(root, current.file)} 저장에 실패해 이름 바꾸기를 되돌렸습니다: ${error.message}` +
          (left.length ? ` 되돌리지 못한 곳: ${left.map(file => relative(root, file) || file).join(", ")}` : "");
      throw error;
    }
    return {action, path, to, files: files.map(([name]) => name), documents, stamp: tokenSignature(folder)};
  }
  throw fail(`알 수 없는 동작: ${action}`, 1);
}
