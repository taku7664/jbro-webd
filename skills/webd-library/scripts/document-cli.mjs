// new HTML 대상 [메타데이터] | blank 대상 | file-info 파일
// save-file 파일 --file HTML [--base-hash 해시] [--mode new|overwrite] [메타데이터]
// 메타데이터: --desc --kind --category --tags a,b --project --source --style --viewport 1200x720
// save-as 파일 대상 | html 파일 [--out HTML]
// --json: 경로, 해시 또는 문서 정보. 0 성공, 1 사용 오류, 2 읽기·저장 실패, 3 없음
import {existsSync, readFileSync} from "node:fs";
import {dirname, resolve} from "node:path";

import {studioModule} from "./studio-link.mjs";
import {blankDocument, fileTarget, openDocument} from "../features/document/document-session.mjs";
import {documentFormat} from "../features/document/document-format.mjs";
import {save} from "../features/document/document-store.mjs";
import {embedProjectBlocks} from "../features/document/new-document.mjs";

const METADATA = ["desc", "kind", "category", "tags", "project", "source", "style", "viewport"];
const COMMANDS = {
  "new": ["html", 2, ...METADATA],
  "blank": ["blank", 1],
  "file-info": ["document", 1],
  "save-file": ["document", 1, "file", "base-hash", "mode", ...METADATA],
  "save-as": ["document", 2],
  "html": ["document", 1, "out"]
};
const fail = message => Object.assign(new Error(message), {code: 1});

/** 파일 명령 판정. @param {string} command @returns {boolean} */
export function documentCommand(command) {
  return Object.hasOwn(COMMANDS, command)
}

/**
 * .jwebd 파일을 작업 사본으로 열어 명령을 실행한다. 내용이 바뀌었을 때만 파일에 저장한다.
 * @param {object} options @param {{index?: number, save?: boolean}} rule
 *   index는 options._에서 파일이 오는 자리. save가 false면 파일을 고치지 않는다(읽기 명령)
 * @param {(options: object, session: object) => unknown} run
 * @returns {Promise<unknown>} run의 결과
 * @throws {Error} .jwebd가 아니면 1, 없으면 3, 저장 충돌 2. run의 HTTP 상태 404는 3, 409는 2로 바꾼다
 */
export async function withDocument(options, {index = 0, save: saves = true}, run) {
  const path = options._[index];
  if (!/\.jwebd$/i.test(path ?? "")) throw fail(`.jwebd 파일을 지정하세요${path ? `: ${path}` : "."}`);
  const {digest, encode} = await documentFormat();
  const session = await openDocument(fileTarget(resolve(path)));
  try {
    const content = () => digest(encode(session.dir, session.id));
    const before = saves ? content() : null;
    const result = await run(options, session);
    if (saves && content() !== before) session.commit();
    return result;
  } catch (error) {
    if (typeof error.code !== "number" || (error.code === 1 && error.status > 400))
      error.code = {404: 3, 409: 2}[error.status] ?? (error.code === "ENOENT" ? 3 : 1);
    throw error;
  } finally {
    session.cleanup();
  }
}

/** 같은 작업 사본과 원본 잠금을 HTTP와 CLI에서 쓴다.
 * @param {string} command @param {object} options
 * @returns {Promise<number>} @throws {Error} 잘못된 인자 또는 파일 오류
 */
export async function runDocument(command, options) {
  const [kind, count, ...allowed] = COMMANDS[command];
  const [input, target] = options._;
  if (options._.length !== count || Object.keys(options).some(key => !["_", "json", ...allowed].includes(key)))
    throw fail("파일 명령의 인자와 옵션을 확인하세요.");
  const show = data => {
    process.stdout.write((options.json ? JSON.stringify(data) : data.html ?? data.path) + "\n");
    return 0
  };
  const output = kind === "blank" ? input : ["new", "save-as"].includes(command) ? target : null;
  if (output && !existsSync(dirname(resolve(output))))
    throw Object.assign(new Error(`폴더가 없습니다: ${dirname(resolve(output))}`), {code: 3});
  if (kind === "blank") return show(await blankDocument(resolve(input)));
  if (kind === "html" && !/\.html?$/i.test(input)) throw fail("원본 HTML을 지정하세요.");
  if (kind === "document" && !/\.jwebd$/i.test(input)) throw fail(".jwebd 문서를 지정하세요.");
  const metadata = Object.fromEntries(METADATA.filter(key => key in options).map(key => [key, options[key]]));
  const session = await openDocument({...fileTarget(resolve(input)), metadata});
  try {
    switch (command) {
      case "file-info": {
        const {digest} = await studioModule("tools/store/formats.mjs");
        return show({
          path: session.info.path,
          hash: digest(readFileSync(session.info.path)),
          meta: JSON.parse(readFileSync(resolve(session.dir, "meta.json"), "utf8"))
        });
      }
      case "new":
        await embedProjectBlocks(session.file, resolve(target));
        return show(session.commit({path: resolve(target)}));
      case "save-as":
        return show(session.commit({path: resolve(target)}));
      case "save-file": {
        if (!options.file || !/\.html?$/i.test(options.file)) throw fail("--file로 HTML을 지정하세요.");
        const {digest} = await studioModule("tools/store/formats.mjs");
        if (options["base-hash"] && digest(readFileSync(session.info.path)) !== options["base-hash"])
          throw Object.assign(new Error("편집 뒤 원본이 바뀌었습니다."), {code: 2});
        const source = await openDocument(fileTarget(resolve(options.file)));
        try {
          save(session.lib, {...metadata, id: session.id, file: source.file, mode: options.mode});
          return show(session.commit());
        } finally {
          source.cleanup()
        }
      }
      case "html": {
        const bytes = readFileSync(session.file);
        if (!options.out) return show({path: session.info.path, html: bytes.toString("utf8")});
        if (!/\.html?$/i.test(options.out)) throw fail("--out은 HTML 파일이어야 합니다.");
        const {writeDocument} = await studioModule("tools/store/document-file.mjs");
        return show({path: resolve(options.out), hash: writeDocument(resolve(options.out), bytes)});
      }
    }
  } finally {
    session.cleanup()
  }
}
