// system-cli.mjs — 디자인 시스템 출력 명령. 편집기 파일 메뉴 "디자인 시스템 출력"과 같은 features/system/system-output.mjs를 쓴다.
//   system build <라이브러리> [--out 폴더] [--dry-run]   tokens.css·tailwind.css·tokens.json·DESIGN.md·styleguide.html·
//                                                        components/*.html을 <라이브러리>/WebD/system/(또는 --out)에 쓴다
import {resolve} from "node:path";
import {buildSystem} from "../features/system/system-output.mjs";
import {out, usage} from "./cli-common.mjs";

const USAGE = "system build <라이브러리> [--out 폴더] [--dry-run]";

/** @param {object} o @returns {Promise<number>} 종료 코드 */
export async function runSystem(o) {
  const [action, target, ...extra] = o._;
  if (action !== "build" || !target || extra.length) throw usage(USAGE);
  const result = await buildSystem(target, {out: o.out ? resolve(o.out) : undefined, dryRun: Boolean(o.dryRun)});
  out(o, result, () => {
    for (const path of result.written)
      console.log(`${result.dryRun ? "쓸" : "쓴"} 파일  ${path}`);
    for (const path of result.skipped)
      console.log(`둔 파일  ${path} (기록에 없는 같은 내용 파일)`);
    for (const path of result.removed)
      console.log(`${result.dryRun ? "지울" : "지운"} 파일  ${path}`);
    for (const warning of result.warnings)
      console.log(`경고 ${warning}`);
    console.log(result.out);
  });
  return 0;
}
