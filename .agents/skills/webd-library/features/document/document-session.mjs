// 파일 탭마다 독립된 작업 사본을 사용한다. HTML을 열기만 한 경우에는 프로젝트에 아무것도 쓰지 않는다.
import {randomUUID} from "node:crypto";
import {
  copyFileSync,
  readdirSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync
} from "node:fs";
import {tmpdir} from "node:os";
import {basename, dirname, extname, isAbsolute, join, resolve} from "node:path";

import {documentFormat, importHtml} from "./document-format.mjs";
import {save, slugify} from "./document-store.mjs";
import {studioModule} from "../../scripts/studio-link.mjs";
import {embedProjectBlocks} from "./new-document.mjs";

const BLANK_HTML =
    "<!doctype html><html lang=\"ko\"><head><meta charset=\"utf-8\"><title>WebD Studio</title></head><body><main style=\"min-height:100vh\"></main></body></html>";

/** 빈 문서도 HTML 변환과 같은 검증과 배타적 저장을 사용한다. */
export async function blankDocument(path, home) {
  if (!isAbsolute(path) || !/\.jwebd$/i.test(path)) throw fail(".jwebd 문서를 지정하세요.");
  const doc = await openDocument({source: path, destination: path, blank: true}, home);
  try {
    await embedProjectBlocks(doc.file, path);
    return doc.commit();
  } finally {
    doc.cleanup();
  }
}

function copyWorkingFiles(from, to) {
  mkdirSync(to, {recursive: true});
  for (const entry of readdirSync(from, {withFileTypes: true})) {
    const source = join(from, entry.name), target = join(to, entry.name);
    if (entry.isDirectory())
      copyWorkingFiles(source, target);
    else if (entry.isFile())
      copyFileSync(source, target);
    else
      throw fail("작업 폴더에 지원하지 않는 파일이 있습니다.");
  }
}
const fail = (message, code = 1) => Object.assign(new Error(message), {code, status: code === 3 ? 404 : 400});
const isHtml = file => /\.html?$/i.test(file);

/** 파일 절대 경로나 만들기 요청(new:{source,target,args})을 읽는다.
 * @param {string} raw @returns {object} @throws {Error} 잘못된 요청 1, 없는 파일 3
 */
export function fileTarget(raw) {
  if (typeof raw !== "string") throw fail("HTML 또는 .jwebd 파일을 지정하세요.");
  let source = raw, destination;
  if (raw.startsWith("new:")) {
    let request;
    try {
      request = JSON.parse(raw.slice(4))
    } catch {
      throw fail("새 파일 요청을 확인하세요.")
    }
    if (!request || typeof request.source !== "string" || !isAbsolute(request.source) || !isHtml(request.source) ||
        typeof request.target !== "string" || !isAbsolute(request.target) || !/\.jwebd$/i.test(request.target) ||
        (request.args !== undefined && (!Array.isArray(request.args) || request.args.length)))
      throw fail("HTML 원본과 .jwebd 저장 위치를 지정하세요.");
    source = request.source;
    destination = resolve(request.target);
    if (existsSync(destination)) throw fail("저장할 파일이 이미 있습니다.");
    if (!existsSync(dirname(destination))) throw fail("저장 폴더가 없습니다.", 3);
  } else if (!isAbsolute(raw))
    throw fail(`파일의 절대 경로를 지정하세요: ${raw}`);
  if (!isHtml(source) && !/\.jwebd$/i.test(source)) throw fail("HTML 또는 .jwebd 파일을 지정하세요.");
  if (!existsSync(source) || !lstatSync(source).isFile()) throw fail("원본 파일이 없습니다.", 3);
  return {
    kind: destination ? "new" : "file",
    source: realpathSync.native(source),
    destination,
    target: raw,
    label: basename(destination ?? source)
  };
}

/** 열기·저장·닫기를 같은 작업 사본에 묶는다.
 * @param {{source:string,destination?:string,metadata?:object}} input metadata는 HTML로 새 문서를 만들 때 적을 값
 * @param {string} [home]
 * @returns {Promise<object>} @throws {Error} 형식 오류 또는 읽기·쓰기 충돌
 */
export async function openDocument({source, destination, blank = false, metadata = {}}, home) {
  const format = await documentFormat();
  const {freeName, checkFileName} = await studioModule("scripts/file-ops.mjs");
  const {settingsDir} = await studioModule("scripts/settings.mjs");
  const root = mkdtempSync(join(tmpdir(), "webd-document-"));
  const lib = join(root, "work");
  const session = randomUUID();
  const name = basename(source, extname(source));
  const id = "asset-" + slugify(name);
  const dir = join(lib, id);
  const file = join(dir, "component.html");
  let current = blank || isHtml(source) ? null : source;
  let expected, seen, outside = null;
  const cleanup = () => rmSync(root, {recursive: true, force: true});
  try {
    if (current) {
      if (lstatSync(source).size > 530 * 1024 * 1024) throw fail("문서 파일이 너무 큽니다.");
      const bytes = readFileSync(source);
      format.extract(bytes, dir, id);
      expected = format.digest(bytes);
    } else {
      const html = join(root, "source.html");
      writeFileSync(html, blank ? BLANK_HTML : importHtml(source));
      save(lib, {kind: "component", ...metadata, file: html, id, name});
    }
    const draftRoot = join(home ?? settingsDir(), "drafts", "webd-studio");
    const getDraftPath = () => current ?
        join(draftRoot, format.digest(Buffer.from(current + "|" + expected)) + ".json") :
        join(root, ".draft.json");
    const draftPath = getDraftPath();
    if (current && existsSync(draftPath)) writeFileSync(join(dir, ".draft.json"), readFileSync(draftPath));
    const next = () => destination ?? freeName(dirname(source), name, ".jwebd");
    return {
      lib,
      id,
      dir,
      file,
      session,
      cleanup,
      get info() {
        return {temporary: !current, path: current ?? source, suggested: basename(current ?? next()), session};
      },
      /** 열어 둔 사이 문서 파일이 밖에서 바뀌었으면 새 해시, 아니면 null. 크기와 시각이 그대로면 파일을 다시 읽지 않는다. */
      changed() {
        if (!current) return null;
        try {
          const {mtimeMs, size} = statSync(current), stamp = [current, mtimeMs, size].join("|");
          if (stamp !== seen) {
            const hash = format.digest(readFileSync(current));
            outside = hash === expected ? null : hash;
            seen = stamp;
          }
        } catch {
          return null;  // 바꾸는 중이거나 지워진 파일은 다음에 다시 본다
        }
        return outside;
      },
      /** 작업 사본을 버리고 문서 파일을 다시 읽는다. @throws {Error} 파일이 없거나 형식이 틀리면 작업 사본은 그대로 */
      reload() {
        if (!current) return;
        const staging = mkdtempSync(join(root, "reload-"));
        try {
          const bytes = readFileSync(current);
          format.extract(bytes, join(staging, id), id);
          rmSync(getDraftPath(), {force: true});
          for (const name of readdirSync(dir))
            rmSync(join(dir, name), {recursive: true, force: true});
          copyWorkingFiles(join(staging, id), dir);
          expected = format.digest(bytes);
          seen = undefined;
          outside = null;
        } finally {
          rmSync(staging, {recursive: true, force: true});
        }
      },
      draft(body) {
        if (!current) return;
        const draftPath = getDraftPath();
        if (body === null)
          rmSync(draftPath, {force: true});
        else {
          mkdirSync(draftRoot, {recursive: true});
          writeFileSync(draftPath, JSON.stringify(body, null, 2) + "\n");
        }
      },
      saveChanges(options, asName) {
        // 저장이 거절돼도 작업 사본의 판과 초안이 바뀌지 않도록 별도 폴더에서 준비한다.
        const staging = mkdtempSync(join(root, "save-"));
        const staged = join(staging, id);
        try {
          copyWorkingFiles(dir, staged);
          const result = save(staging, options);
          const saved = this.commit({asName}, staged);
          copyWorkingFiles(staged, dir);
          return {...result, saved};
        } finally {
          rmSync(staging, {recursive: true, force: true})
        }
      },
      commit({asName, path} = {}, sourceDir = dir) {
        let target = path ?? current ?? next();
        if (asName !== undefined) {
          const chosen = checkFileName(asName);
          target =
              join(dirname(current ?? destination ?? source), /\.jwebd$/i.test(chosen) ? chosen : chosen + ".jwebd");
        }
        if (!/\.jwebd$/i.test(target)) throw fail("저장할 파일은 .jwebd여야 합니다.");
        const create = !current || path !== undefined || asName !== undefined;
        const bytes = format.encode(sourceDir, id);
        const previous = getDraftPath();
        const hash = format.writeDocument(
            target, bytes,
            {home, expected: create ? undefined : expected, validate: written => format.validate(written, id)});
        current = target;
        expected = hash;
        seen = undefined;
        outside = null;
        rmSync(previous, {force: true});
        return {path: target, hash, ...(create ? {created: target} : {})};
      }
    };
  } catch (error) {
    cleanup();
    throw error
  }
}

/** 저장된 문서를 저장한 화면 크기로 그린다. @param {string} file @returns {Promise<Buffer>} PNG */
export async function documentThumbnail(file) {
  const format = await documentFormat();
  const {snapshotHtml} = await studioModule("tools/browser/snapshot.mjs");
  const files = format.validate(readFileSync(file), "thumbnail");
  const {viewport} = JSON.parse(files.get("meta.json").toString("utf8"));
  const dir = mkdtempSync(join(tmpdir(), "webd-thumbnail-"));
  try {
    const html = join(dir, "component.html");
    writeFileSync(html, files.get("component.html"));
    return await snapshotHtml(html, {width: viewport?.width ?? 1200, height: viewport?.height ?? 720, max: 1024});
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}
