// studio.mjs — /studio 명령과 플러그인 진입점. 홈 서버를 연다(library.mjs open과 같다).
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const cli = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));
process.exitCode = spawnSync(process.execPath, [cli, "open", ...process.argv.slice(2)], {stdio: "inherit"}).status ?? 1;
