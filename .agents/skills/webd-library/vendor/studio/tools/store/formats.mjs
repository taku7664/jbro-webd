import {createHash} from "node:crypto";
import {readZip, writeZip} from "../zip/zip.mjs";

export const digest = data => createHash("sha256").update(data).digest("hex");
export const fail = (message, code = 1) => Object.assign(new Error(message), {code});
// 묶음 안 원본 하나의 최대 크기
const MAX_BLOB = 128 * 1024 * 1024;
export function json(bytes) {
  try {
    return JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes));
  } catch {
    throw fail("올바른 UTF-8 JSON 파일이 필요해요.");
  }
}
// 원본이 필요한 파일만 ZIP으로 묶고, 프리셋은 일반 JSON으로 읽을 수 있게 둔다.
export function pack(document, blobs) {
  const data = JSON.stringify(document);
  if (blobs.size > 1024 || Buffer.byteLength(data) > 8 * 1024 * 1024 ||
      [...blobs.values()].reduce((n, b) => n + b.length, 0) > 512 * 1024 * 1024)
    throw fail("묶음의 원본은 합계 512 MiB, 기록은 8 MiB까지 지원해요.");
  if (!blobs.size) return Buffer.from(data);
  return writeZip([
    {name: "manifest.json", data},
    ...Array.from(blobs, ([sha, data]) => ({name: "blobs/" + sha, data, compress: false}))
  ]);
}

export function unpack(bytes, extension) {
  const blobs = new Map();
  let doc;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      const zip = readZip(bytes);
      if (!zip.has("manifest.json") || zip.entry("manifest.json").size > 8 * 1024 * 1024 ||
          new Set(zip.names).size !== zip.names.length || zip.entries.length > 1025 ||
          zip.entries.reduce((n, e) => n + e.size, 0) > 520 * 1024 * 1024)
        throw fail("묶음 크기 오류");
      doc = json(zip.read("manifest.json"));
      for (const entry of zip.entries) {
        if (entry.name === "manifest.json") continue;
        if (!/^blobs\/[0-9a-f]{64}$/.test(entry.name) || entry.size > MAX_BLOB) throw fail("원본 경로 오류");
        const body = entry.read(), sha = entry.name.slice(6);
        if (digest(body) !== sha) throw fail("해시 오류");
        blobs.set(sha, body);
      }
    } catch {
      throw fail("손상되었거나 지원하지 않는 JBro 묶음이에요.");
    }
  } else {
    if (bytes.length > 8 * 1024 * 1024) throw fail("JSON 기록은 8 MiB까지 지원해요.");
    doc = json(bytes);
  }
  if (!doc || doc.schema !== 1 || doc.format !== extension) throw fail("파일 확장자와 형식 또는 버전이 맞지 않아요.");
  return {doc, blobs};
}
