// tokens-cli.mjs — 프로젝트 디자인 토큰 명령. 편집기와 같은 해석(features/tokens/project-tokens.mjs)을 쓴다.
//   tokens show  <라이브러리> [--mode <모드>]   토큰별 타입·값·별칭·문제
//   tokens css   <라이브러리>                   문서에 넣는 CSS 변수 스타일시트
//   tokens check <라이브러리>                   문제만. 하나라도 있으면 종료 코드 2. 문서 CSS가 토큰을 덮어쓰면 경고
//   tokens sync  <라이브러리> [--dry-run]       .jwebd마다 토큰 블록만 바꾼다. 이전 내용은 버전으로 남는다
//   tokens init  <라이브러리> [--seed <#hex|색상각>] [--chroma muted|balanced|vivid]  시작 토큰 파일을 만든다
//   tokens table <라이브러리>                   편집기 토큰 패널과 같은 표(모드별 값, 쓰는 곳)
//   tokens set    <라이브러리> <경로> <값> [--mode <모드>]     값 바꾸기(값은 #hex·16px·{별칭} 같은 입력 글)
//   tokens add    <라이브러리> <경로> <값> --type <타입>        새 토큰
//   tokens delete <라이브러리> <경로>                          쓰는 곳이 있으면 지우지 않고 종료 코드 2
//   tokens rename <라이브러리> <경로> <새 경로> [--dry-run]    별칭과 문서의 var()를 함께 고친다
//   tokens lint <라이브러리|문서>                토큰 밖 값(하드코딩)과 정리할 :root 토큰. 하나라도 있으면 종료 코드 2
//   tokens fix  <라이브러리|문서> --exact [--dry-run]  같은 값 토큰이 있는 것만 var()로 바꾼다. 이전 내용은 버전으로 남는다
//   tokens allow <라이브러리> <값>               토큰 밖 값으로 보지 않을 값("320px" 또는 "width: 320px")
//   tokens adopt <라이브러리|문서> [--dry-run]   문서 :root 토큰 중 프로젝트와 같은 것은 지우고, 없는 것은 라이브러리 토큰으로 옮긴다
//   tokens extract <라이브러리|문서> [--image 파일.png] [--apply [--only 경로,경로] [--dry-run]]
//                                             문서 CSS(와 이미지 색)에서 비슷한 값을 묶어 토큰 후보를 낸다. --apply는 후보를
//                                             토큰으로 더하고 문서 값을 var()로 바꿔 새 버전으로 저장한다
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, relative} from "node:path";
import {documentPaths} from "../features/document/document-list.mjs";
import {save} from "../features/document/document-store.mjs";
import {
  addLintAllow,
  lintAllow,
  loadProjectTokens,
  tokenChoices,
  tokenFolder,
  tokenSignature
} from "../features/tokens/project-tokens.mjs";
import {editTokens, initTokens, tokenTable} from "../features/tokens/token-edit.mjs";
import {layerCss, shadowedTokens, stripTokenBlock, withTokenBlock} from "../features/tokens/token-block.mjs";
import {stripComponentBlock, withComponentBlock} from "../ui/components.mjs";
import {findHardcoded, findLocalTokens, removeLocalTokens, replaceHardcoded} from "../ui/hardcode.mjs";
import {extractFromStyles, replaceExtracted} from "../ui/token-extract.mjs";
import {replaceStyleBlocks, styleBlocks} from "../ui/css-model.mjs";
import {out, usage} from "./cli-common.mjs";
import {withDocument} from "./document-cli.mjs";
import {studioModule} from "./studio-link.mjs";

const USAGE =
    "tokens show|css|check|sync|init|table <라이브러리> | set|add <라이브러리> <경로> <값> | delete <라이브러리> <경로> | " +
    "rename <라이브러리> <경로> <새 경로> | lint <라이브러리|문서> | fix <라이브러리|문서> --exact [--dry-run] | " +
    "allow <라이브러리> <값> | adopt <라이브러리|문서> [--dry-run] | " +
    "extract <라이브러리|문서> [--image 파일.png] [--apply [--only 경로,경로] [--dry-run]]";
const EDITS = {
  set: 2,
  add: 2,
  delete: 1,
  rename: 2
};
const FAILED = 2;
const fail = (message, code) => Object.assign(new Error(message), {code});

/** @param {object} o @returns {Promise<number>} 종료 코드 */
export async function runTokens(o) {
  const [action, target, ...extra] = o._;
  const count = EDITS[action] ?? 0;
  const known = [
    "show", "css", "check", "sync", "init", "table", "lint", "fix", "adopt", "allow", "extract", ...Object.keys(EDITS)
  ];
  if (!known.includes(action) || !target || extra.length !== (action === "allow" ? 1 : count) ||
      (action === "fix" && !o.exact))
    throw usage(USAGE);
  if (action === "allow") {
    const {root} = await loadProjectTokens(target);
    const allow = addLintAllow(root, extra[0]);
    out(o, {root, allow}, () => console.log(`허용 값 ${allow.length}개: ${allow.join(", ")}`));
    return 0;
  }
  if (action === "adopt") return runAdopt(o, target);
  if (action === "extract") return runExtract(o, target);
  if (action === "init") return runInit(o, target);
  if (action === "lint" || action === "fix") return runLint(o, action, target);
  if (action === "table") {
    const table = await tokenTable(target);
    out(o, table, () => {
      for (const row of table.rows)
        console.log(
            `${row.name}  ${table.modes.map(mode => row.values[mode]?.text ?? "-").join(" | ")}  쓰는 곳 ${row.uses}`);
    });
    return 0;
  }
  if (count) return runEdit(o, action, target, extra);
  const result = await loadProjectTokens(target);
  if (action === "sync") return runSync(o, result);
  const {root, folder, files, problems, css, modes} = result;
  if (action === "css") {
    out(o, {root, folder, css}, () => process.stdout.write(css));
    return 0;
  }
  if (action === "check") {
    const shadowed = files.length ? await shadowedInDocuments(root, css) : [];
    out(o, {root, folder, problems, shadowed}, () => {
      if (!problems.length) console.log(files.length ? "문제 없음" : "토큰 파일이 없습니다: " + folder);
      for (const p of problems)
        console.log(`${p.source ?? ""} ${p.path || "(파일)"} [${p.code}] ${p.message}`);
      for (const {path, names} of shadowed)
        console.log(`경고 ${path}: 문서 CSS가 토큰을 덮어씀 ${names.join(", ")}`);
    });
    return problems.length ? FAILED : 0;
  }
  const mode = o.mode ? modes.find(m => m.name === o.mode) : modes[0];
  if (o.mode && !mode)
    throw Object.assign(new Error(`${o.mode} 모드가 없습니다: ${modes.map(m => m.name).join(", ")}`), {code: 3});
  const tokens = mode ?
      [...mode.tokens.values()].map(
          ({path, type, value, aliasOf, problems: list}) => ({path, type, value, aliasOf, problems: list})) :
      [];
  out(o, {root, folder, files, modes: modes.map(m => m.name), mode: mode?.name ?? null, tokens, problems}, () => {
    for (const t of tokens)
      console.log(`${t.path}  ${t.type ?? "?"}  ${t.aliasOf ? "{" + t.aliasOf + "} " : ""}${
          t.problems.length ? "문제: " + t.problems[0].message : JSON.stringify(t.value)}`);
  });
  return 0;
}

/** 프로젝트 .jwebd마다 토큰 블록을 현재 라이브러리 토큰으로 바꾼다. 토큰 파일이 깨졌으면 아무것도 바꾸지 않는다. */
async function runSync(o, {root, files, problems, css}) {
  if (problems.some(problem => !problem.path))
    throw fail("토큰 파일을 읽지 못해 문서를 바꾸지 않았습니다. tokens check로 확인하세요.", FAILED);
  if (!files.length) throw fail(`토큰 파일이 없습니다: ${tokenFolder(root)}`, 3);
  const block = layerCss(css);
  const changed = [], same = [];
  for (const path of documentPaths(root)) {
    const name = relative(root, path);
    const stale = await withDocument({_: [path]}, {save: !o.dryRun}, async (_, session) => {
      const html = readFileSync(session.file, "utf8");
      const next = withTokenBlock(stripTokenBlock(html).html, block);
      if (next === html) return false;
      if (!o.dryRun) saveDocument(session, next);
      return true;
    });
    (stale ? changed : same).push(name);
  }
  out(o, {root, dryRun: Boolean(o.dryRun), changed, unchanged: same.length}, () => {
    for (const name of changed)
      console.log((o.dryRun ? "바뀔 문서  " : "바꾼 문서  ") + name);
    console.log(`토큰 블록 ${o.dryRun ? "바뀔" : "바꾼"} 문서 ${changed.length}개, 그대로 ${same.length}개`);
  });
  return 0;
}

/** 문서 하나를 새 내용으로 저장한다(이전 내용은 버전으로 남는다). */
function saveDocument(session, html) {
  const dir = mkdtempSync(join(tmpdir(), "webd-tokens-"));
  try {
    writeFileSync(join(dir, "component.html"), html);
    save(session.lib, {id: session.id, file: join(dir, "component.html")});
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

/**
 * 토큰 밖 값 찾기·같은 값 바꾸기. 편집기 토큰 패널과 같은 findHardcoded·replaceHardcoded를 쓴다.
 * 대상이 .jwebd·HTML 파일이면 그 문서만, 아니면 프로젝트의 모든 .jwebd.
 */
async function runLint(o, action, target) {
  const project = await loadProjectTokens(target);
  const tokens = await tokenChoices(project);
  const lint = await studioModule("tools/tokens/lint.mjs");
  const allow = lintAllow(project.root);
  const paths = /\.(jwebd|html?)$/i.test(target) ? [target] : documentPaths(project.root);
  const fix = action === "fix";
  const documents = [];
  for (const path of paths) {
    const report = await withDocument({_: [path]}, {save: fix && !o.dryRun}, async (_, session) => {
      const html = readFileSync(session.file, "utf8");
      // 컴포넌트 블록(마스터 CSS)은 이 문서의 CSS가 아니므로 보지 않고 그대로 다시 붙인다
      const {html: tokenless, css} = stripTokenBlock(html);
      const {html: body, css: components} = stripComponentBlock(tokenless);
      const styles = styleBlocks(body);
      const found = findHardcoded(styles, tokens, lint, {allow});
      const local = findLocalTokens(styles, tokens, lint)
                        .map(({line, name, value, kind, type, path}) => ({line, name, value, kind, type, path}));
      const exact = found.filter(hit => hit.match === "exact");
      if (fix && exact.length && !o.dryRun)
        saveDocument(
            session,
            withTokenBlock(
                withComponentBlock(replaceStyleBlocks(body, replaceHardcoded(styles, exact)), components), css));
      return {found, local, replaced: fix ? exact.length : 0};
    });
    documents.push({
      path: relative(project.root, path) || path,
      replaced: report.replaced,
      local: report.local,
      found: report.found.map(
          ({selector, property, value, line, text, type, match, candidates}) =>
              ({selector, property, value, line, text, type, match, candidates: candidates.map(c => c.name)}))
    });
  }
  const count = match => documents.reduce((n, d) => n + d.found.filter(f => match(f.match)).length, 0);
  const summary = {exact: count(m => m === "exact"), near: count(m => m === "near"), none: count(m => m === "none")};
  out(o, {root: project.root, dryRun: Boolean(o.dryRun), allow, summary, documents}, () => {
    for (const d of documents) {
      for (const f of d.found)
        console.log(`${d.path}:${f.line} ${f.selector} { ${f.property}: ${f.text} } ${f.match}${
            f.candidates.length ? " → " + f.candidates.join(", ") : ""}`);
      for (const l of d.local)
        console.log(`${d.path}:${l.line} :root ${l.name}: ${l.value} ${LOCAL_KIND[l.kind]}${
            l.kind === "move" ? " → " + l.path : ""}`);
    }
    const done = fix ? ` · ${o.dryRun ? "바꿀" : "바꾼"} 값 ${documents.reduce((n, d) => n + d.replaced, 0)}개` : "";
    console.log(`같은 값 ${summary.exact} · 가까운 값 ${summary.near} · 토큰 없음 ${summary.none}${done}`);
  });
  if (fix) return 0;
  // 문서 :root에 정리할 토큰(프로젝트와 같은 값·프로젝트에 없는 값)이 있어도 실패로 본다. 값이 다른 것은 알림만.
  const tidy = documents.reduce((n, d) => n + d.local.filter(l => l.kind !== "differs").length, 0);
  return summary.exact + summary.near + summary.none + tidy ? FAILED : 0;
}

const LOCAL_KIND = {
  duplicate: "라이브러리 토큰과 같음(tokens adopt로 지우기)",
  move: "라이브러리에 없음(tokens adopt로 옮기기)",
  differs: "라이브러리 토큰과 다름(문서 값이 이김)"
};

/**
 * 문서 :root 토큰 정리. 프로젝트와 같은 값은 지우고, 프로젝트에 없는 것은 토큰 파일에 더한 뒤 지운다.
 * 이름이 같고 값이 다른 것은 그대로 둔다. 편집기 토큰 탭과 같은 findLocalTokens를 쓴다.
 */
async function runAdopt(o, target) {
  const lint = await studioModule("tools/tokens/lint.mjs");
  const {root} = await loadProjectTokens(target);
  const paths = /\.(jwebd|html?)$/i.test(target) ? [target] : documentPaths(root);
  const documents = [];
  for (const path of paths) {
    // 앞 문서에서 옮긴 토큰을 다음 문서가 중복으로 보도록 문서마다 다시 읽는다
    const tokens = await tokenChoices(await loadProjectTokens(root));
    const result = await withDocument({_: [path]}, {save: !o.dryRun}, async (_, session) => {
      const html = readFileSync(session.file, "utf8");
      // 컴포넌트 블록(마스터 CSS)은 이 문서의 CSS가 아니므로 보지 않고 그대로 다시 붙인다
      const {html: tokenless, css} = stripTokenBlock(html);
      const {html: body, css: components} = stripComponentBlock(tokenless);
      const styles = styleBlocks(body);
      const items = findLocalTokens(styles, tokens, lint).filter(item => item.kind !== "differs");
      if (!o.dryRun && items.length) {
        for (const item of items.filter(item => item.kind === "move"))
          await editTokens(root, {
            action: "add",
            path: item.path,
            type: item.type,
            text: item.text,
            stamp: tokenSignature(tokenFolder(root))
          });
        saveDocument(
            session,
            withTokenBlock(
                withComponentBlock(replaceStyleBlocks(body, removeLocalTokens(styles, items)), components), css));
      }
      return items.map(({name, value, kind, path: tokenPath}) => ({name, value, kind, path: tokenPath}));
    });
    documents.push({path: relative(root, path) || path, items: result});
  }
  out(o, {root, dryRun: Boolean(o.dryRun), documents}, () => {
    for (const d of documents)
      for (const item of d.items)
        console.log(
            `${d.path} ${item.name}: ${item.value} ${item.kind === "move" ? "→ 토큰 " + item.path : "지움(같은 값)"}`);
    console.log(`${o.dryRun ? "바꿀" : "바꾼"} 항목 ${documents.reduce((n, d) => n + d.items.length, 0)}개`);
  });
  return 0;
}

/** 문서 원문을 토큰 블록·컴포넌트 블록과 문서 CSS로 나눈다. */
function splitDocument(html) {
  const {html: tokenless, css} = stripTokenBlock(html);
  const {html: body, css: components} = stripComponentBlock(tokenless);
  return {body, css, components, styles: styleBlocks(body)};
}

/**
 * 토큰 뽑기. 편집기 토큰 탭 "토큰 뽑기"와 같은 token-extract.mjs + tools/tokens/extract.mjs를 쓴다.
 * --apply 없이는 후보만 낸다. --apply는 고른 후보(--only, 없으면 전부)를 토큰 파일에 한 번에 더하고 문서마다 바꾼다.
 */
async function runExtract(o, target) {
  const modules = {
    lint: await studioModule("tools/tokens/lint.mjs"),
    extract: await studioModule("tools/tokens/extract.mjs")
  };
  const project = await loadProjectTokens(target);
  const tokens = await tokenChoices(project);
  const allow = lintAllow(project.root);
  const paths = /\.(jwebd|html?)$/i.test(target) ? [target] : documentPaths(project.root);
  const sources = [];
  for (const path of paths)
    sources.push(await withDocument(
        {_: [path]}, {}, async (_, session) => splitDocument(readFileSync(session.file, "utf8")).styles));
  let extra = [];
  if (o.image) {
    const {decodePng} = await studioModule("tools/image/png.mjs");
    extra = modules.extract.imagePieces(modules.extract.imageColors(decodePng(readFileSync(o.image)).data));
  }
  const {candidates, covered} = extractFromStyles(sources, tokens, modules, {allow, extra});
  const only = o.only ? String(o.only).split(",").map(s => s.trim()).filter(Boolean) : null;
  if (only?.some(path => !candidates.some(c => c.path === path)))
    throw fail(`후보에 없는 경로: ${only.filter(path => !candidates.some(c => c.path === path)).join(", ")}`, 3);
  const chosen = only ? candidates.filter(c => only.includes(c.path)) : candidates;
  const show = ({path, type, value, count, members}) => ({path, type, value, count, members});
  if (!o.apply) {
    out(o, {root: project.root, covered, candidates: candidates.map(show)}, () => {
      for (const c of candidates)
        console.log(`${c.path}  ${c.value}  ×${c.count}${
            c.members.length > 1 ? "  (" + c.members.map(m => `${m.value}×${m.count}`).join(", ") + ")" : ""}`);
      console.log(`후보 ${candidates.length}개 · 이미 토큰이 있는 값 ${covered}곳`);
    });
    return 0;
  }
  if (!chosen.length) throw fail("더할 후보가 없습니다.", 3);
  if (!o.dryRun)
    await editTokens(project.root, {
      action: "add-many",
      stamp: tokenSignature(tokenFolder(project.root)),
      tokens: chosen.map(c => ({path: c.path, type: c.type, text: c.value}))
    });
  // 더한 토큰이 문서 안에서도 보이도록 토큰 블록을 지금 라이브러리 토큰으로 바꿔 넣는다
  const block = layerCss((await loadProjectTokens(project.root)).css);
  const documents = [];
  for (const path of paths) {
    const count = await withDocument({_: [path]}, {save: !o.dryRun}, async (_, session) => {
      const {body, components, styles} = splitDocument(readFileSync(session.file, "utf8"));
      const result = replaceExtracted(styles, chosen, modules, {allow});
      if (result.count && !o.dryRun)
        saveDocument(
            session, withTokenBlock(withComponentBlock(replaceStyleBlocks(body, result.styles), components), block));
      return result.count;
    });
    documents.push({path: relative(project.root, path) || path, replaced: count});
  }
  out(o, {root: project.root, dryRun: Boolean(o.dryRun), added: chosen.map(show), documents}, () => {
    for (const d of documents)
      console.log(`${d.path} ${o.dryRun ? "바꿀" : "바꾼"} 값 ${d.replaced}개`);
    console.log(`${o.dryRun ? "더할" : "더한"} 토큰 ${chosen.length}개: ${chosen.map(c => c.path).join(", ")}`);
  });
  return 0;
}

/** 빈 토큰 폴더에 시작 토큰 파일을 쓴다(편집기 토큰 패널과 같은 initTokens). */
async function runInit(o, target) {
  const {findProject} = await studioModule("scripts/project.mjs");
  const seed = o.seed === undefined ? undefined : /^#/.test(o.seed) ? o.seed : Number(o.seed);
  const result = await initTokens(findProject(target).root, {seed, chroma: o.chroma});
  out(o, result, () => console.log(`시작 토큰 ${result.files.length}개 파일: ${result.folder}`));
  return 0;
}

/** 문서 자체 CSS가 라이브러리 토큰을 다시 정의한 곳. 경고일 뿐 종료 코드에는 넣지 않는다. */
async function shadowedInDocuments(root, css) {
  const found = [];
  for (const path of documentPaths(root)) {
    const names = await withDocument(
        {_: [path]}, {save: false}, (_, session) => shadowedTokens(readFileSync(session.file, "utf8"), css));
    if (names.length) found.push({path: relative(root, path), names});
  }
  return found;
}

/** 토큰 패널과 같은 고치기. CLI는 읽은 직후의 서명을 그대로 쓴다. */
async function runEdit(o, action, target, [path, second]) {
  const {root} = await loadProjectTokens(target);
  const request =
      {action, path, stamp: tokenSignature(tokenFolder(root)), mode: o.mode, type: o.type, dryRun: o.dryRun};
  if (action === "rename")
    request.to = second;
  else
    request.text = second;
  try {
    const result = await editTokens(root, request);
    out(o, result,
        () => console.log(`${action} ${path}${result.to ? " → " + result.to : ""}: ${
                [...(result.files ?? [result.file]), ...(result.documents ?? [])].filter(Boolean).join(", ")}`));
    return 0;
  } catch (error) {
    if (error.code === 409) error.code = FAILED;
    throw error;
  }
}
