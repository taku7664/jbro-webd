// blocks-cli.mjs — 내장 섹션 블록 명령. 편집기 컴포넌트 탭 "섹션 블록"과 같은 블록(ui/section-blocks.mjs)을 쓴다.
//   blocks list                          블록 이름과 ID
//   blocks html <ID>                     블록 HTML과 CSS
//   blocks add <문서> <ID> [--dry-run]   문서 본문 끝에 넣고 없는 CSS만 마지막 <style>에 더해 새 버전으로 저장한다
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {BLOCKS, blockById, insertBlock} from "../ui/section-blocks.mjs";
import {out, usage} from "./cli-common.mjs";
import {saveDocument} from "./components-cli.mjs";
import {withDocument} from "./document-cli.mjs";

const USAGE = "blocks list | html <ID> | add <문서> <ID> [--dry-run]";

/** @param {object} o @returns {Promise<number>} 종료 코드 */
export async function runBlocks(o) {
  const [action, ...rest] = o._;
  if (action === "list" && !rest.length) {
    const list = BLOCKS.map(({id, name}) => ({id, name}));
    out(o, {blocks: list}, () => list.forEach(b => console.log(`${b.id}  ${b.name}`)));
    return 0;
  }
  const id = action === "html" ? rest[0] : rest[1];
  const block = id && blockById(id);
  if (!["html", "add"].includes(action) || rest.length !== (action === "html" ? 1 : 2)) throw usage(USAGE);
  if (!block) throw Object.assign(new Error(`없는 블록입니다: ${id}. blocks list로 확인하세요.`), {code: 3});
  if (action === "html") {
    out(o, {id, name: block.name, html: block.html, css: block.css},
        () => console.log(`<style>\n${block.css}\n</style>\n${block.html}`));
    return 0;
  }
  const path = resolve(rest[0]);
  if (!/\.jwebd$/i.test(path)) throw usage(".jwebd 문서를 지정하세요.");
  const changed = await withDocument({_: [path]}, {save: !o.dryRun}, async (_, session) => {
    const html = readFileSync(session.file, "utf8");
    const next = insertBlock(html, block);
    if (!o.dryRun) saveDocument(session, next);
    return next !== html;
  });
  out(o, {path, id, dryRun: Boolean(o.dryRun), changed},
      () => console.log(`${o.dryRun ? "넣을" : "넣은"} 블록  ${block.name}  ${path}`));
  return 0;
}
