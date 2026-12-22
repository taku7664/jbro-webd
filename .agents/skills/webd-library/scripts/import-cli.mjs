// import [라이브러리] [--from <보관함|다른 라이브러리>] [--folder <폴더>(하위 포함)] [--items <ID>,<ID>] [--dry-run]
// 프리셋을 라이브러리로 복사하고 보관함 폴더를 가상 폴더로 옮긴다. --from을 빼면 예전 프리셋 보관함(WEBD_LIBRARY·~/.webd/library)이다.
// --json: --dry-run이면 {kind,from,root,items:[{id,name,folder,path,exists}]},
//   실행하면 {root,imported:[{id,name,path,notes}],skipped:[{id,name,reason}],canceled}
// 종료 코드: 0 성공(건너뛴 것이 있어도 하나 이상 가져옴) · 1 사용 오류 · 2 하나도 가져오지 못함·취소 · 3 대상 없음
import {resolve} from "node:path";

import {planImport, runImport} from "../features/import/import-presets.mjs";
import {libDir} from "../features/import/library-entries.mjs";
import {out, usage} from "./cli-common.mjs";

const OPTIONS = ["_", "json", "from", "folder", "items", "dryRun", "lib"];

/** @param {object} options @returns {Promise<number>} 종료 코드 */
export async function runImportCommand(options) {
  if (options._.length !== 1 || Object.keys(options).some(key => !OPTIONS.includes(key)))
    throw usage("import [라이브러리] [--from <보관함|라이브러리>] [--folder <폴더>] [--items <ID>,<ID>] [--dry-run]");
  const plan = await planImport({from: options.from ? resolve(options.from) : libDir(), root: options._[0]});
  let items = plan.items;
  if (options.items) {
    const ids = String(options.items).split(",").map(id => id.trim()).filter(Boolean);
    const unknown = ids.find(id => !items.some(item => item.id === id));
    if (unknown) throw Object.assign(new Error(`가져올 프리셋을 찾지 못했습니다: ${unknown}`), {code: 3});
    items = items.filter(item => ids.includes(item.id));
  }
  if (options.folder !== undefined) {
    const folder = options.folder.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
    items = items.filter(item => item.folder === folder || (folder !== "" && item.folder.startsWith(folder + "/")));
  }
  if (!items.length) throw Object.assign(new Error("조건에 맞는 프리셋이 없습니다."), {code: 3});
  if (options.dryRun) {
    out(options, {...plan, items}, () => {
      for (const item of items)
        process.stdout.write(`${item.exists ? "있음  " : "복사  "}${item.path}\n`);
    });
    return 0;
  }
  const result = await runImport(plan, {ids: items.map(item => item.id)});
  out(options, {root: plan.root, ...result}, () => {
    for (const {path, notes} of result.imported)
      process.stdout.write(`복사  ${path}${notes.length ? ` (${notes.join(" · ")})` : ""}\n`);
    for (const {name, reason} of result.skipped)
      process.stdout.write(`건너뜀  ${name} — ${reason}\n`);
    process.stdout.write(`복사 ${result.imported.length}개 · 건너뜀 ${result.skipped.length}개\n`);
  });
  return result.canceled || !result.imported.length ? 2 : 0;
}
