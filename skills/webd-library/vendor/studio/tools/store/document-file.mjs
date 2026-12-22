// 프로젝트 문서 공통 쓰기. 새 파일은 기존 경로를 덮지 않고, 원본은 잠금 안에서 판을 확인한다.
import {randomUUID} from "node:crypto";
import {
  linkSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  openSync,
  closeSync,
  lstatSync,
  copyFileSync,
  constants
} from "node:fs";
import {dirname, join} from "node:path";

import {withFileLock} from "../lock/file-lock.mjs";
import {digest} from "./formats.mjs";

function conflict() {
  return Object.assign(
      new Error("파일이 다른 곳에서 변경됐습니다. 다른 이름으로 저장하거나 다시 열어 주세요."),
      {code: 2, status: 409, conflict: true});
}

/**
 * 검증한 바이트를 같은 폴더에서 교체한다. expected가 없으면 새 파일만 만든다.
 * @param {string} file @param {Buffer} bytes
 * @param {{expected?:string,home?:string,validate?:(bytes:Buffer)=>void}} [options]
 * @returns {string} 저장한 바이트의 해시
 * @throws {Error} 기존 파일 또는 원본 충돌
 */
export function writeDocument(file, bytes, {expected, home, validate} = {}) {
  const hash = digest(bytes);
  function commit() {
    const temporary = join(dirname(file), "." + randomUUID() + ".tmp");
    const fd = openSync(temporary, "wx", 0o600);
    try {
      try {
        writeFileSync(fd, bytes)
      } finally {
        closeSync(fd)
      }
      const recorded = readFileSync(temporary);
      if (digest(recorded) !== hash) throw new Error("기록한 파일이 원본 데이터와 다릅니다.");
      validate?.(recorded);
      if (expected) {
        if (!lstatSync(file).isFile() || digest(readFileSync(file)) !== expected) throw conflict();
        renameSync(temporary, file);
      } else {
        try {
          linkSync(temporary, file)
        } catch (error) {
          if (!["ENOTSUP", "EOPNOTSUPP", "EPERM", "ENOSYS"].includes(error.code)) throw error;
          copyFileSync(temporary, file, constants.COPYFILE_EXCL);
        }
      }
      return hash;
    } finally {
      rmSync(temporary, {force: true})
    }
  }
  try {
    return expected ? withFileLock(file, commit, {home}) : commit()
  } catch (error) {
    if (expected && ["ENOENT", "BUSY"].includes(error.code)) throw conflict();
    if (error.code === "EEXIST")
      throw Object.assign(
          new Error("같은 이름의 파일이 있습니다. 다른 이름을 골라 주세요.", {cause: error}), {status: 409, code: 1});
    throw error;
  }
}
