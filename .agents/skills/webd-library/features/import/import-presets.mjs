// import-presets.mjs — 예전 프리셋 보관함이나 다른 라이브러리의 문서를 라이브러리로 복사한다.
// 원본은 읽기만 한다. 프리셋 하나는 라이브러리 바로 아래 .jwebd 파일 하나가 되고, 보관함의 폴더(meta.json의 folder)는
// 같은 이름의 가상 폴더가 된다.
// .jwebd는 정적 HTML만 담으므로 스크립트가 그리던 화면은 처음 그려진 모습으로 굳혀 픽셀이 같을 때만 쓴다.
// 화면(studio-entry.mjs)과 CLI(scripts/import-cli.mjs)가 같은 함수를 부른다.
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync
} from "node:fs";
import {tmpdir} from "node:os";
import {basename, dirname, extname, join, relative, resolve, sep} from "node:path";

import {studioModule} from "../../scripts/studio-link.mjs";
import {bundleHtml, documentFormat, isStaticHtml} from "../document/document-format.mjs";
import {documentPaths} from "../document/document-list.mjs";
import {PRESET_FOLDER} from "../document/project-settings.mjs";
import {loadEntries} from "./library-entries.mjs";
import {assignFolder, folderOf, readFolders} from "../library/library-folders.mjs";

const EXTENSION = ".jwebd";
const MAX_SEGMENT = 100;
const fail = (message, code) => Object.assign(new Error(message), {code});
const slashes = path => path.split(sep).join("/");

/** 폴더·파일 이름 한 마디를 Windows에서도 쓸 수 있게 고친다. 쓸 글자가 없으면 "프리셋". */
function safeSegment(raw) {
  const name = String(raw ?? "")
                   .normalize("NFC")
                   .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
                   .replace(/\s+/g, " ")
                   .trim()
                   .slice(0, MAX_SEGMENT)
                   .replace(/^\.+|[. ]+$/g, "");
  if (!name) return "프리셋";
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? "_" + name : name;
}
const safeFolder = path => String(path ?? "").split(/[\\/]/).filter(Boolean).map(safeSegment).join("/");

// 다른 보관함에 ID가 같은 프리셋이 있을 수 있어 만든 시각까지 적는다. 보관함 경로는 PC마다 달라 적지 않는다.
const originKey = ({id, createdAt}) => `${id}@${createdAt ?? ""}`;

function libraryItems(lib) {
  return loadEntries(lib)
      .filter(entry => typeof entry.id === "string" && existsSync(join(lib, entry.id, "component.html")))
      .map(entry => ({
             id: entry.id,
             name: entry.name || entry.id,
             folder: safeFolder(entry.folder),
             origin: originKey(entry)
           }));
}

function projectItems(root) {
  return documentPaths(root).map(path => {
    const folder = slashes(relative(root, dirname(path))).replace(new RegExp(`^${PRESET_FOLDER}(?:/|$)`, "i"), "");
    const id = slashes(relative(root, path));
    return {id, name: basename(path, extname(path)), folder: folderOf(readFolders(root), id) || folder};
  });
}

/** 프로젝트의 WebD/ 아래에서 보관함 출처가 적힌 파일을 찾는다. @returns {Map<string, string>} 출처 → 파일 경로 */
function importedOrigins(root, format) {
  const dir = join(root, PRESET_FOLDER), origins = new Map();
  if (!existsSync(dir)) return origins;
  for (const path of documentPaths(dir)) {
    try {
      const meta = JSON.parse(format.validate(readFileSync(path), "preset").get("meta.json").toString("utf8"));
      if (meta.importedFrom) origins.set(meta.importedFrom, path);
    } catch {  // 읽을 수 없는 문서는 출처도 알 수 없다. 이름이 겹치면 다음 번호를 쓴다
    }
  }
  return origins;
}

/**
 * 가져올 수 있는 프리셋과 저장할 자리를 정한다. 아무것도 쓰지 않는다.
 * 보관함에서 가져온 파일에는 출처(meta.json의 importedFrom)가 있어, 이름을 바꾸거나 WebD/ 안에서 옮겨도 이미 가져온 것을
 * 알아본다. 다른 프로젝트에서는 같은 자리에 파일이 있으면 이미 가져온 것으로 본다.
 * @param {{from: string, root: string}} input from은 보관함 폴더 또는 다른 프로젝트(폴더·.jstudio), root는 받을 프로젝트
 * @returns {Promise<{kind: "library"|"project", from: string, root: string,
 *   items: {id: string, name: string, folder: string, path: string, exists: boolean}[]}>}
 *   items는 폴더·이름 순서. exists면 그 자리에 이미 파일이 있어 가져오지 않는다
 * @throws 코드 1: 같은 프로젝트를 지정함 · 코드 3: 보관함이나 프로젝트가 없음
 */
export async function planImport({from, root}) {
  const {findProject} = await studioModule("scripts/project.mjs");
  const target = findProject(resolve(root)).root;
  const source = resolve(from);
  if (!existsSync(source)) throw fail(`가져올 곳을 찾지 못했습니다: ${source}`, 3);
  let project = null;
  try {
    project = findProject(source).root;
  } catch (error) {
    if (error.code !== 3) throw error;  // 프로젝트 밖이면 보관함으로 읽는다
  }
  if (project && realpathSync(project) === realpathSync(target))
    throw fail("지금 라이브러리와 다른 라이브러리를 골라 주세요.", 1);
  if (!project && !statSync(source).isDirectory()) throw fail("보관함 폴더나 라이브러리를 지정하세요.", 1);
  const found = project ? projectItems(project) : libraryItems(source);
  if (!project && !found.length) throw fail(`프리셋이 없는 폴더입니다: ${source}`, 3);
  const taken = new Set();
  const origins = project ? new Map() : importedOrigins(target, await documentFormat());
  const items = found
                    .sort(
                        (a, b) => a.folder.localeCompare(b.folder, "ko") || a.name.localeCompare(b.name, "ko") ||
                            (a.id < b.id ? -1 : 1))
                    .map(({origin, ...item}) => {
                      const imported = origins.get(origin);
                      if (imported) return {...item, path: imported, exists: true};
                      const folder = join(target, PRESET_FOLDER);
                      const stem = safeSegment(item.name);
                      for (let n = 1;; n++) {
                        const path = join(folder, stem + (n === 1 ? "" : " " + n) + EXTENSION);
                        if (taken.has(path.toLowerCase())) continue;
                        const exists = existsSync(path);
                        // 이름만 같은 다른 프리셋이면 다음 번호로 간다.
                        if (exists && !project) continue;
                        taken.add(path.toLowerCase());
                        return {...item, path, exists};
                      }
                    });
  return {kind: project ? "project" : "library", from: project ?? source, root: target, items};
}

/** 과거 버전을 정적 HTML로 모은다. 스크립트나 넣을 수 없는 자료가 있으면 null */
function staticVersion(file, source) {
  try {
    const {html} = bundleHtml(readFileSync(file, "utf8"), source);
    return isStaticHtml(html) ? html : null;
  } catch (error) {
    if (error.status === 422) return null;
    throw error;
  }
}

/** 보관함 프리셋 하나를 .jwebd로 옮길 수 있게 고친 사본을 만든다. @returns {Promise<string[]>} 달라진 점 */
async function prepareCopy(source, copy, freeze) {
  const notes = [];
  const html = readFileSync(join(source, "component.html"), "utf8");
  const bundled = bundleHtml(html, source);
  if (bundled.fonts) notes.push("외부 글꼴 링크 제외");
  let next = bundled.html;
  if (!isStaticHtml(next)) {
    const {viewport} = JSON.parse(readFileSync(join(source, "meta.json"), "utf8"));
    next = await freeze(next, viewport ?? {});
    if (!isStaticHtml(next)) throw fail("정적 HTML로 옮길 수 없는 내용이 있습니다.", 2);
    notes.push("스크립트 제외, 처음 화면으로 고정");
  }
  let hasDropped = false;
  const walk = (from, to, rel) => {
    mkdirSync(to, {recursive: true});
    for (const entry of readdirSync(from, {withFileTypes: true})) {
      const path = join(from, entry.name), name = rel + entry.name;
      if (entry.isDirectory()) walk(path, join(to, entry.name), name + "/");
      if (!entry.isFile()) continue;
      if (!["history/", ".comment-snapshots/"].includes(rel) || extname(entry.name) !== ".html") {
        copyFileSync(path, join(to, entry.name));
        continue;
      }
      const old = staticVersion(path, source);
      if (old === null)
        hasDropped = true;
      else
        writeFileSync(join(to, entry.name), old, "utf8");
    }
  };
  walk(source, copy, "");
  writeFileSync(join(copy, "component.html"), next, "utf8");
  // 폴더는 실제 폴더로 옮겼으므로 문서에는 남기지 않는다.
  const {folder, ...meta} = JSON.parse(readFileSync(join(copy, "meta.json"), "utf8"));
  writeFileSync(
      join(copy, "meta.json"), JSON.stringify({...meta, importedFrom: originKey({...meta, id: basename(source)})}),
      "utf8");
  if (hasDropped) notes.push("옮길 수 없는 과거 버전 제외");
  if (existsSync(join(source, ".draft.json"))) notes.push("저장하지 않은 편집 내용 제외");
  return notes;
}

/**
 * 고른 프리셋을 복사한다. 하나가 실패해도 나머지를 계속하고, 이미 있는 파일은 덮지 않는다.
 * @param {Awaited<ReturnType<typeof planImport>>} plan
 * @param {{ids?: string[], onStep?: (name: string) => void, canceled?: () => boolean}} [options]
 *   ids를 빼면 전부. canceled가 true를 돌려주면 다음 프리셋부터 멈춘다
 * @returns {Promise<{imported: {id: string, name: string, path: string, notes: string[]}[],
 *   skipped: {id: string, name: string, reason: string}[], canceled: boolean}>}
 * @throws 코드 3: ids에 목록에 없는 프리셋이 있음
 */
export async function importPresets(plan, {ids, onStep = () => {}, canceled = () => false} = {}) {
  const unknown = ids?.find(id => !plan.items.some(item => item.id === id));
  if (unknown !== undefined) throw fail(`가져올 프리셋을 찾지 못했습니다: ${unknown}`, 3);
  const chosen = ids ? plan.items.filter(item => ids.includes(item.id)) : plan.items;
  const format = await documentFormat();
  const {createFreezer, FREEZE_TOLERANCE} = await studioModule("tools/browser/freeze.mjs");
  const freezer = createFreezer();
  const freeze = async (html, viewport) => {
    const result = await freezer.freeze(html, viewport);
    if (result.ratio > FREEZE_TOLERANCE)
      throw fail(`스크립트를 빼면 화면이 달라집니다(${(result.ratio * 100).toFixed(2)}%).`, 2);
    return result.html;
  };
  const imported = [], skipped = [];
  const temp = mkdtempSync(join(tmpdir(), "webd-import-"));
  try {
    for (const item of chosen) {
      if (canceled()) return {imported, skipped, canceled: true};
      onStep(item.name);
      const {id, name, path} = item;
      const copy = join(temp, "preset");
      try {
        if (item.exists) throw fail("이미 가져온 프리셋입니다.", 1);
        if (existsSync(path)) throw fail("같은 이름의 파일이 이미 있습니다.", 1);
        let bytes, notes = [];
        if (plan.kind === "project") {
          const source = join(plan.from, ...id.split("/"));
          if (!lstatSync(source).isFile()) throw fail("파일이 아닙니다.", 1);
          bytes = readFileSync(source);
        } else {
          notes = await prepareCopy(join(plan.from, id), copy, freeze);
          bytes = format.encode(copy, "preset");
        }
        const folder = dirname(path);
        mkdirSync(folder, {recursive: true});
        if (relative(realpathSync(plan.root), realpathSync(folder)).startsWith(".."))
          throw fail("라이브러리 밖을 가리키는 폴더입니다.", 1);
        format.writeDocument(path, bytes, {validate: data => format.validate(data, "preset")});
        if (item.folder) assignFolder(plan.root, slashes(relative(plan.root, path)), item.folder);
        imported.push({id, name, path, notes});
      } catch (error) {
        skipped.push({id, name, reason: error.message});
      } finally {
        rmSync(copy, {recursive: true, force: true});
      }
    }
    return {imported, skipped, canceled: false};
  } finally {
    await freezer.close();
    rmSync(temp, {recursive: true, force: true});
  }
}

/**
 * 가져오기를 공용 작업 기록에 남기며 실행한다(작업 표시줄의 진행률·취소). 화면과 CLI가 함께 쓴다.
 * @param {Awaited<ReturnType<typeof planImport>>} plan @param {{ids?: string[], home?: string}} [options]
 * @returns {ReturnType<typeof importPresets>}
 */
export async function runImport(plan, {ids, home} = {}) {
  const {startJob} = await studioModule("scripts/jobs.mjs");
  const job = await startJob({
    tool: "webd-studio",
    kind: "import",
    label: "프리셋 가져오기",
    total: ids?.length ?? plan.items.length,
    ...(home ? {home} : {})
  });
  if (job.canceled()) return {imported: [], skipped: [], canceled: true};
  let started = false;
  try {
    const result = await importPresets(plan, {
      ids,
      canceled: job.canceled,
      onStep(name) {
        if (started)
          job.step(name);
        else
          job.progress(0, name);
        started = true;
      }
    });
    for (const {name, reason} of result.skipped)
      job.log(`건너뜀: ${name} — ${reason}`);
    if (result.canceled)
      job.cancel();
    else {
      job.step();
      job.finish({imported: result.imported.length, skipped: result.skipped.length});
    }
    return result;
  } catch (error) {
    job.fail(error);
    throw error;
  } finally {
    job.close();
  }
}
