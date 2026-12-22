// library-entries.mjs — 예전 프리셋 보관함(~/.webd/library)을 읽는다. 가져오기만 쓰고 아무것도 쓰지 않는다.
import {existsSync, readdirSync, readFileSync} from "node:fs";
import {homedir} from "node:os";
import {join, resolve} from "node:path";

/** 보관함 위치. 환경변수 WEBD_LIBRARY, 없으면 ~/.webd/library. @returns {string} */
export function libDir() {
  return resolve(process.env.WEBD_LIBRARY || join(homedir(), ".webd", "library"));
}

/** 읽을 수 있는 프리셋만 반환한다. @param {string} lib @returns {object[]} */
export function loadEntries(lib) {
  if (!existsSync(lib)) return [];
  const out = [];
  for (const name of readdirSync(lib)) {
    if (name.startsWith(".")) continue;
    const metaPath = join(lib, name, "meta.json");
    if (!existsSync(metaPath)) continue;
    try {
      out.push(JSON.parse(readFileSync(metaPath, "utf8")));
    } catch {
      process.stderr.write(`경고: meta.json을 읽지 못함 — ${metaPath}\n`);
    }
  }
  return out;
}
