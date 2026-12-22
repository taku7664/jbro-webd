// folders-cli.mjs — 라이브러리 가상 폴더. 홈 화면의 폴더 트리와 같은 파일(.folders.json)과 계산을 쓴다.
// 문서 파일은 움직이지 않는다. 폴더를 지우면 안의 문서는 상위 폴더로 간다.
//   folder list [라이브러리]
//   folder add <폴더> [--lib 라이브러리] · rename <폴더> <새 폴더> · remove <폴더>
//   folder move <문서.jwebd…> <폴더>   ""는 맨 위. 라이브러리는 문서 위치에서 찾는다
// 종료 코드: 0 성공 · 1 사용 오류(잘못된 이름·같은 폴더 있음) · 3 없는 폴더·문서, 라이브러리 밖 문서
import {existsSync} from "node:fs";
import {relative, resolve} from "node:path";

import {
  addFolder, folderOf, moveDocuments, readFolders, removeFolder, renameFolder
} from "../features/library/library-folders.mjs";
import {out, usage} from "./cli-common.mjs";
import {studioModule} from "./studio-link.mjs";

const USAGE = "folder list [라이브러리] | add <폴더> | rename <폴더> <새 폴더> | remove <폴더> | move <문서…> <폴더>";

/** @param {object} o @param {(o: object, raw?: string) => Promise<string>} libraryOf @returns {Promise<number>} */
export async function runFolders(o, libraryOf) {
  const [action, ...args] = o._;
  const show = (lib, data = readFolders(lib)) => {
    out(o, data, () => {
      for (const folder of data.folders) console.log(folder);
      for (const [rel, folder] of Object.entries(data.items)) console.log(`  ${folder}  ${rel}`);
    });
    return 0;
  };
  if (action === "list" && args.length <= 1) return show(await libraryOf(o, args[0]));
  if (action === "add" && args.length === 1) {
    const lib = await libraryOf(o);
    return show(lib, addFolder(lib, args[0]));
  }
  if (action === "rename" && args.length === 2) {
    const lib = await libraryOf(o);
    return show(lib, renameFolder(lib, args[0], args[1]));
  }
  if (action === "remove" && args.length === 1) {
    const lib = await libraryOf(o);
    return show(lib, removeFolder(lib, args[0]));
  }
  if (action === "move" && args.length >= 2) {
    const folder = args.at(-1), paths = args.slice(0, -1).map(path => resolve(path));
    const {findProject} = await studioModule("scripts/project.mjs");
    const lib = findProject(paths[0]).root;
    const rels = paths.map(path => {
      const rel = relative(lib, path).split("\\").join("/");
      if (!existsSync(path) || rel.startsWith("..") || !rel.toLowerCase().endsWith(".jwebd"))
        throw Object.assign(new Error(`라이브러리 안 .jwebd 문서가 아닙니다: ${path}`), {code: 3});
      return rel;
    });
    const data = moveDocuments(lib, rels, folder);
    out(o, {lib, moved: rels.map(rel => ({rel, folder: folderOf(data, rel)}))},
        () => rels.forEach(rel => console.log(`${folderOf(data, rel) || "(맨 위)"}  ${rel}`)));
    return 0;
  }
  throw usage(USAGE);
}
