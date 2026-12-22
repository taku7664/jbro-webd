#!/usr/bin/env node
// library.mjs — WebD Studio CLI. 의존성 없음, Node 22+.
//
// 문서는 .jwebd 파일 하나다. 화면 HTML, 메타데이터, 이전 버전, 지침, 코멘트가 그 안에 있다.
// 문서는 라이브러리(기본 ~/.webd/studio, WEBD_STUDIO 또는 --lib) 바로 아래에 두고, 폴더는 가상 폴더(.folders.json)로 나눈다.
// 아래 <라이브러리>를 빼면 기본 라이브러리를 쓴다.
// 아래 <파일>은 .jwebd 경로다. 내용을 바꾸는 명령만 그 파일에 저장한다.
//
// 명령:
//   open   [라이브러리|문서.jwebd] [--port <번호>] [--no-open]  홈(가상 폴더·카드)을, 문서면 그 편집기를 브라우저로 연다.
//          Ctrl+C로 닫는다
//   folder list|add|rename|remove … · move <문서…> <폴더>    가상 폴더(folders-cli.mjs)
//   import [라이브러리] [--from <보관함|다른 라이브러리>] [--folder <폴더>] [--items <ID>,<ID>] [--dry-run]
//          예전 프리셋 보관함(~/.webd/library)의 프리셋을 .jwebd로 복사한다(import-cli.mjs). 원본은 그대로 둔다
//   list   [라이브러리·폴더] [--q <검색어>] [--kind <종류>] [--category <분류>] [--tag <태그>] [--since YYYY-MM-DD]
//          [--until YYYY-MM-DD] [--sort created|updated|name|category] [--order asc|desc]   폴더 아래의 .jwebd를 찾는다
//   new · blank · file-info · save-file · save-as · html    document-cli.mjs 참조
//   show   <파일>                                메타데이터
//   versions list|show|delete|prune <파일> · comments … <파일> · guidelines … <파일>
//          guidelines example <파일> --ref <예시 ID> [--out <새 파일>]   등록한 사진·HTML 예시를 파일로 꺼낸다
//   restore <파일> --file <버전 파일>            이전 버전(versions list <파일>)을 새 버전으로 다시 저장한다
//   theme  list | show | set <ID>                홈과 편집기의 화면 테마(~/.webd)
//   tokens show|css|check|sync|init|table|lint|fix [라이브러리] · set|add|delete|rename <라이브러리> <경로> …
//          디자인 토큰(<라이브러리>/tokens/, tokens-cli.mjs). sync는 문서의 토큰 블록을, init은 시작 토큰을 만든다
//   components list|check [라이브러리] · sync <라이브러리|문서> [--dry-run]
//          문서를 넘나드는 컴포넌트 마스터·인스턴스(components-cli.mjs)
//   blocks list | html <ID> | add <문서> <ID> [--dry-run]   내장 섹션 블록(blocks-cli.mjs)
//   system build [라이브러리] [--out 폴더] [--dry-run]        디자인 시스템 출력(<라이브러리>/system, system-cli.mjs)
//
// 모든 명령은 --json을 받는다: 결과를 JSON으로 stdout에 쓰고, 실패하면 {"error","code"}를 stderr에 쓴다.
// 종료 코드: 0 성공 · 1 사용 오류 · 2 그 밖의 실패(브라우저·측정 실패 등) · 3 대상 없음

import {spawn} from "node:child_process";
import {readFileSync, writeFileSync} from "node:fs";
import {basename, join, resolve} from "node:path";
import {pathToFileURL} from "node:url";

import {reviewAction} from "../features/document/document-store.mjs";
import {usage} from "./cli-common.mjs";
import {documentCommand, runDocument, withDocument} from "./document-cli.mjs";
import {runImportCommand} from "./import-cli.mjs";
import {runFolders} from "./folders-cli.mjs";
import {runList, runRestore} from "./output-cli.mjs";
import {studioModule, studioSettings} from "./studio-link.mjs";
import {runTokens} from "./tokens-cli.mjs";
import {runComponents} from "./components-cli.mjs";
import {runBlocks} from "./blocks-cli.mjs";
import {runSystem} from "./system-cli.mjs";

const COMMANDS = [
  "open", "folder", "import", "list", "new", "blank", "file-info", "save-file", "save-as", "html", "show", "versions",
  "comments", "guidelines", "restore", "theme", "tokens", "components", "blocks", "system"
];

/** 결과가 언제나 JSON인 명령. 오류도 JSON으로 쓴다. */
const JSON_ONLY = ["guidelines", "comments", "versions", "theme"];

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const o = {_: []};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--json")
      o.json = true;
    else if (a === "--dry-run")
      o.dryRun = true;
    else if (a === "--exact")
      o.exact = true;
    else if (a === "--apply")
      o.apply = true;
    else if (a === "--no-open")
      o.noOpen = true;
    else if (a.startsWith("--")) {
      const [k, v] =
          a.includes("=") ? [a.slice(2, a.indexOf("=")), a.slice(a.indexOf("=") + 1)] : [a.slice(2), rest[++i]];
      if (v === undefined) throw usage(`${a}에 값이 없습니다.`);
      o[k] = v;
    } else
      o._.push(a);
  }
  return {cmd, o};
}

/** 화면 테마(홈·편집기 공통, ~/.webd/settings). 결과는 언제나 JSON이다. */
async function runTheme(o) {
  const [action = "show", id, ...extra] = o._;
  if (extra.length || (id && action !== "set")) throw usage("theme list | show | set <ID>");
  const settings = await studioSettings({deep: false});
  const actions = {
    list: () => settings.THEMES.map(({id, name}) => ({id, name})),
    show: () => ({theme: settings.readSettings().theme}),
    set: () => ({theme: settings.writeTheme(id)})
  };
  if (!Object.hasOwn(actions, action)) throw usage("theme list | show | set <ID>");
  console.log(JSON.stringify(actions[action](), null, 2));
  return 0;
}

/** 지침·코멘트·버전 명령. 결과는 언제나 JSON이다. @returns {number} 종료 코드 */
function runReview(command, o, session) {
  const [action] = o._;
  const options = {...o, baseHash: o["base-hash"]};
  if (command === "guidelines" && action === "set" && o.file) options.text = readFileSync(o.file, "utf8");
  if (command === "guidelines" && action === "photo") {
    if (!o.file) throw usage("사진 파일을 --file로 지정하세요.");
    options.data = readFileSync(o.file).toString("base64");
    options.label ??= basename(o.file);
  }
  if (command === "guidelines" && action === "example" && o.out) {
    const {guidelines} = reviewAction(session.lib, session.id, command, "show", options);
    const ref = guidelines?.references.find(item => item.id === o.ref);
    if (!ref) throw Object.assign(new Error("해당 시점에 등록된 예시가 없습니다."), {code: 3});
    const path = resolve(o.out);
    const source = ref.asset.startsWith("guideline-media/") ? ref.asset : join(".guidelines", ref.asset);
    writeFileSync(path, readFileSync(join(session.dir, source)), {flag: "wx"});
    console.log(JSON.stringify({path, target: ref.target, label: ref.label}, null, 2));
    return 0;
  }
  if (command === "comments" && action === "apply") {
    if (!o.file) throw usage("--file에 수정된 HTML 경로를 지정하세요.");
    options.html = readFileSync(o.file, "utf8");
  }
  console.log(JSON.stringify(reviewAction(session.lib, session.id, command, action, options), null, 2));
  return 0;
}

function runShow(o, session) {
  const meta = JSON.parse(readFileSync(join(session.dir, "meta.json"), "utf8"));
  console.log(JSON.stringify({...meta, file: session.info.path}, null, 2));
  return 0;
}

/** 라이브러리 폴더(--lib, 없으면 기본 위치). 표지 파일이 없으면 만든다. @returns {Promise<string>} */
async function libraryOf(o, raw) {
  const {defaultLibrary, ensureLibrary} = await studioModule("scripts/project.mjs");
  return ensureLibrary(raw ?? o.lib ?? defaultLibrary());
}

/** 위치 인자 index에 라이브러리가 빠졌으면 기본 라이브러리를 넣는다 */
async function withLibrary(o, index) {
  if (o._.length === index) o._.push(await libraryOf(o));
  return o;
}

function openBrowser(url) {
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] :
      process.platform === "darwin"                ? ["open", [url]] :
                                                     ["xdg-open", [url]];
  try {
    spawn(cmd, args, {stdio: "ignore", detached: true}).unref();
  } catch {}
}

/** 홈 서버를 열고 Ctrl+C까지 기다린다. 주소(토큰 포함)는 이 터미널에만 쓴다. */
async function runOpen(o) {
  if (o._.length > 1) throw usage("open [라이브러리 또는 문서.jwebd] 형식입니다.");
  const doc = /\.jwebd$/i.test(o._[0] ?? "") ? resolve(o._[0]) : null;
  let lib;
  if (doc) {
    const {findProject} = await studioModule("scripts/project.mjs");
    lib = findProject(doc).root;
  } else {
    lib = await libraryOf(o, o._[0]);
  }
  const {startHome} = await import("./home-server.mjs");
  const home = await startHome({lib, port: o.port ? Number(o.port) : 0});
  const editor = doc ? await home.openDocument(doc) : null;
  if (o.json)
    console.log(JSON.stringify({url: home.url, lib, ...(editor ? {editor} : {})}));
  else
    console.log(`WebD 스튜디오: ${home.url}\n${editor ? `편집기: ${editor}\n` : ""}라이브러리: ${lib}\n닫으려면 Ctrl+C`);
  if (!o.noOpen) openBrowser(editor ?? home.url);
  await new Promise(done => {
    process.once("SIGINT", done);
    process.once("SIGTERM", done);
    process.once("disconnect", done);
  });
  await home.close();
  return 0;
}

/** @param {string} cmd @param {object} o @returns {Promise<number>} 종료 코드 */
function run(cmd, o) {
  if (documentCommand(cmd)) return runDocument(cmd, o);
  switch (cmd) {
    case "open":
      return runOpen(o);
    case "folder":
      return runFolders(o, libraryOf);
    case "import":
      return withLibrary(o, 0).then(runImportCommand);
    case "list":
      return withLibrary(o, 0).then(runList);
    case "theme":
      return runTheme(o);
    case "tokens":
      return withLibrary(o, 1).then(runTokens);
    case "components":
      return withLibrary(o, 1).then(runComponents);
    case "blocks":
      return runBlocks(o);
    case "system":
      return withLibrary(o, 1).then(runSystem);
    case "guidelines":
    case "comments":
    case "versions":
      return withDocument(o, {index: 1}, (options, session) => runReview(cmd, options, session));
    case "show":
      return withDocument(o, {save: false}, runShow);
    case "restore":
      return withDocument(o, {}, runRestore);
    default:
      throw usage(`명령: ${COMMANDS.join(" · ")} (모든 명령 --json)`);
  }
}

/** @param {string[]} argv @returns {Promise<number>} 종료 코드 */
async function runCli(argv) {
  let options = {json: argv.includes("--json")};
  try {
    const {cmd, o} = parseArgs(argv);
    options = {...o, json: o.json || JSON_ONLY.includes(cmd)};
    return await run(cmd, o);
  } catch (error) {
    const code = typeof error.code === "number" ? error.code :
                                                  {400: 1, 404: 3}[error.status] ?? (error.code === "ENOENT" ? 3 : 2);
    console.error(options.json ? JSON.stringify({error: error.message, code}) : error.message);
    return code;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  process.exitCode = await runCli(process.argv.slice(2));
