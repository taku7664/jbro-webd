import {createHash, randomUUID} from "node:crypto";
import {existsSync, mkdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {fail, revision, versions, writeAtomic} from "../comments/review.mjs";
import {targets} from "../../ui/review-targets.mjs";

const EMPTY = "empty";
const empty = () => ({text: "", references: []});
const read = file => readFileSync(file, "utf8");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
function string(value, name) {
  if (typeof value !== "string") fail(name + " 값이 필요합니다.");
  return value;
}
function content(dir, key) {
  if (key === EMPTY) return empty();
  if (!/^[a-f0-9]{64}$/.test(key)) fail("지침 기록 식별자가 잘못됐습니다.");
  return JSON.parse(read(join(dir, ".guidelines", key + ".json")));
}
export function currentGuidelines(dir) {
  const file = join(dir, ".guidelines", "current");
  return existsSync(file) ? read(file) : EMPTY;
}
function storeBlob(dir, folder, name, bytes) {
  const parent = join(dir, folder);
  mkdirSync(parent, {recursive: true});
  const file = join(parent, name);
  if (!existsSync(file)) writeAtomic(file, bytes);
}
function picture(bytes) {
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpg";
  if (["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString())) return "gif";
  if (bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP") return "webp";
  fail("PNG, JPEG, GIF 또는 WebP 사진을 선택하세요.");
}
function savedKey(dir, version) {
  if (version === "current") {
    const meta = JSON.parse(read(join(dir, "meta.json")));
    return meta.savedGuidelines?.htmlHash === revision(read(join(dir, "component.html"))) ? meta.savedGuidelines.key :
                                                                                            null;
  }
  // versions가 검증한 파일명만 sidecar 경로에 사용한다.
  const {file, html} = versions(dir, "show", version);
  const path = join(dir, ".guidelines", "versions", file + ".json");
  if (!existsSync(path)) return null;
  const record = JSON.parse(read(path));
  return record?.htmlHash === revision(html) ? record.key : null;
}
export function guidelines(dir, action, input = {}) {
  const liveRevision = currentGuidelines(dir);
  const version = input.version;
  if (action === "show" || action === "example") {
    const key = version ? savedKey(dir, version) : liveRevision;
    const doc = key === null ? null : content(dir, key);
    if (action === "show") return {revision: key, liveRevision, guidelines: doc};
    const ref = doc?.references.find(r => r.id === input.ref && r.kind === "example");
    if (!ref || !/^[a-f0-9]{64}\.html$/.test(ref.asset)) fail("해당 시점에 등록된 예시가 없습니다.", 404);
    return {html: read(join(dir, ".guidelines", ref.asset)), target: ref.target, label: ref.label};
  }
  if (input.revision !== liveRevision) fail("지침이 바뀌었거나 revision이 없습니다. 현재 지침을 다시 조회하세요.", 409);
  let doc = content(dir, liveRevision);
  if (action === "set") {
    doc.text = string(input.text, "지침 원문");
  } else if (action === "photo") {
    const encoded = string(input.data, "사진");
    const bytes = Buffer.from(encoded, "base64");
    const ext = picture(bytes);
    const file = digest(bytes) + "." + ext;
    const note = string(input.note ?? "", "참고 메모");
    storeBlob(dir, "guideline-media", file, bytes);
    doc.references.push({
      id: randomUUID(),
      kind: "photo",
      label: string(input.label, "사진 이름"),
      note,
      asset: "guideline-media/" + file
    });
  } else if (action === "pin") {
    const historic = version && version !== "current";
    const html = historic ? versions(dir, "show", version).html : read(join(dir, "component.html"));
    if (input.baseHash && input.baseHash !== revision(html)) fail("예시를 선택한 뒤 HTML이 바뀌었습니다.", 409);
    if (input.target && !targets(html).some(t => t.target === input.target))
      fail("저장된 HTML에서 해당 요소를 찾지 못했습니다.");
    const asset = digest(html) + ".html";
    storeBlob(dir, ".guidelines", asset, html);
    doc.references.push({
      id: randomUUID(),
      kind: "example",
      label: input.label || input.target || version || "현재 HTML",
      note: string(input.note ?? "", "참고 메모"),
      target: input.target || null,
      sourceVersion: version || "current",
      asset
    });
  } else if (action === "note" || action === "remove") {
    const index = doc.references.findIndex(r => r.id === input.ref);
    if (index < 0) fail("레퍼런스를 찾지 못했습니다.", 404);
    if (action === "remove")
      doc.references.splice(index, 1);
    else
      doc.references[index].note = string(input.note, "참고 메모");
  } else if (action === "restore") {
    const key = savedKey(dir, version);
    if (key === null) fail("당시 지침 기록 없음", 404);
    if (input.snapshot && key !== input.snapshot) fail("선택한 저장 시점이 변경되었습니다.", 409);
    doc = content(dir, key);
  } else
    fail("알 수 없는 지침 작업입니다.");
  const serialized = JSON.stringify(doc);
  const key = doc.text || doc.references.length ? digest(serialized) : EMPTY;
  if (liveRevision !== key) {
    const root = join(dir, ".guidelines");
    mkdirSync(root, {recursive: true});
    if (key !== EMPTY) storeBlob(dir, ".guidelines", key + ".json", serialized);
    writeAtomic(join(root, "current"), key);
  }
  return {revision: key, liveRevision: key, guidelines: doc};
}
