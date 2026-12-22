// zip.mjs — 의존성 없는 ZIP 쓰기·읽기(jbro-studio 공용 도구). 공용 묶음 파일(store/formats.mjs)이
// 쓴다. 도구는 studio-link의 studioModule("tools/zip/zip.mjs")로 불러 쓴다.
//
// 쓰기  writeZip([{name, data, compress, mtime}], {date})  → Buffer
//       compress: true(기본)면 DEFLATED(node:zlib deflateRawSync), false면 STORED(그대로).
//       (method: "deflate"|"store"로도 줄 수 있다.) mtime은 항목 시각(기본 date, 그것도 없으면 지금).
//       data가 문자열이면 UTF-8로 담는다. 이름은 UTF-8이고 플래그 0x0800을 켠다.
// 읽기  readZip(buffer) → {entries, names, has(name), entry(name), read(nameOrEntry)}  (ZIP이 아니면 BadZipFile)
//       중앙 디렉터리에서 목록을 읽는다. entries[i] = {name, size(풀었을 때 바이트), compressedSize, method, crc,
//       isDirectory, read()}. read()는 압축을 풀고 크기·CRC를 확인한다.
//       이름·크기 검사는 부르는 쪽(예: 리그 project.mjs 백업 가져오기)이 entries로 한다.
// ZIP64(파일 65,535개 또는 4GB 넘음)·암호화·분할 ZIP은 지원하지 않고 BadZipFile 오류를 낸다.
import {deflateRawSync, inflateRawSync} from "node:zlib";

export const STORED = 0;
export const DEFLATED = 8;
const METHODS = {
  store: STORED,
  deflate: DEFLATED,
  [STORED]: STORED,
  [DEFLATED]: DEFLATED
};

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const END_SIG = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const UTF8_FLAG = 0x0800;
const MAX16 = 0xffff;
const MAX32 = 0xffffffff;

/** ZIP이 아니거나 깨졌거나 지원하지 않는 형식(ZIP64·암호화 등). Python zipfile.BadZipFile에 해당한다. */
export class BadZipFile extends Error {
  constructor(message) {
    super(message);
    this.name = "BadZipFile";
  }
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++)
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++)
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Date → [DOS 시각, DOS 날짜]. ZIP은 1980~2107년, 2초 단위다(Python zipfile과 같이 현지 시각). */
function dosTime(date) {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return [time, day];
}

const toBytes = (data) =>
    (typeof data === "string"  ? Buffer.from(data, "utf8") :
         Buffer.isBuffer(data) ? data :
                                 Buffer.from(data.buffer, data.byteOffset, data.byteLength));

/**
 * ZIP 바이트를 만든다.
 * @param {{name: string, data: string|Uint8Array, compress?: boolean, method?: "deflate"|"store", mtime?: Date}[]} files
 * @param {{date?: Date}} [options]  mtime이 없는 항목의 시각(기본 지금)
 */
export function writeZip(files, {date = new Date()} = {}) {
  if (files.length >= MAX16)
    throw new BadZipFile(
        `ZIP에 담을 파일이 너무 많아요(${files.length}개, 최대 ${MAX16 - 1}개). ZIP64는 지원하지 않아요.`);
  const seen = new Set();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = String(file.name);
    if (!name || seen.has(name)) throw new BadZipFile(`ZIP 항목 이름이 비었거나 겹쳐요: ${JSON.stringify(name)}`);
    seen.add(name);
    const method =
        file.compress !== undefined ? (file.compress ? DEFLATED : STORED) : METHODS[file.method ?? "deflate"];
    if (method === undefined) throw new BadZipFile(`알 수 없는 ZIP 저장 방식이에요: ${file.method}`);
    const [time, day] = dosTime(file.mtime ?? date);
    const raw = toBytes(file.data);
    const body = method === DEFLATED ? deflateRawSync(raw) : raw;
    const nameBytes = Buffer.from(name, "utf8");
    if (nameBytes.length > MAX16) throw new BadZipFile(`ZIP 항목 이름이 너무 길어요: ${name.slice(0, 40)}…`);
    if (raw.length >= MAX32 || body.length >= MAX32)
      throw new BadZipFile(`${name}: 4GB가 넘는 파일은 담을 수 없어요(ZIP64 미지원).`);
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIG, 0);
    local.writeUInt16LE(20, 4);  // 풀 때 필요한 버전 2.0
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(CENTRAL_SIG, 0);
    entry.writeUInt16LE(20, 4);  // 만든 버전 2.0, MS-DOS 속성
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(UTF8_FLAG, 8);
    entry.writeUInt16LE(method, 10);
    entry.writeUInt16LE(time, 12);
    entry.writeUInt16LE(day, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    // 30 extra, 32 comment, 34 disk, 36 internal attr, 38 external attr: 0
    entry.writeUInt32LE(offset, 42);

    chunks.push(local, nameBytes, body);
    central.push(entry, nameBytes);
    offset += local.length + nameBytes.length + body.length;
    if (offset >= MAX32) throw new BadZipFile("ZIP이 4GB를 넘어요(ZIP64 미지원).");
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0);
  if (offset + centralSize >= MAX32) throw new BadZipFile("ZIP이 4GB를 넘어요(ZIP64 미지원).");
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_SIG, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, ...central, end]);
}

// 이름에 UTF-8 플래그가 없으면 Python zipfile처럼 cp437로 읽는다.
const CP437 =
    "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";
function decodeName(bytes, utf8) {
  if (utf8) return new TextDecoder("utf-8").decode(bytes);
  let s = "";
  for (const b of bytes)
    s += b < 0x80 ? String.fromCharCode(b) : CP437[b - 0x80];
  return s;
}

function findEnd(buf) {
  const stop = Math.max(0, buf.length - 22 - MAX16);
  for (let i = buf.length - 22; i >= stop; i--) {
    if (buf.readUInt32LE(i) === END_SIG && i + 22 + buf.readUInt16LE(i + 20) <= buf.length) return i;
  }
  return -1;
}

/**
 * ZIP 바이트에서 중앙 디렉터리를 읽는다. 압축은 read를 부를 때 푼다.
 * @param {Uint8Array} data
 */
export function readZip(data) {
  const buf = toBytes(data);
  const end = buf.length >= 22 ? findEnd(buf) : -1;
  if (end < 0) throw new BadZipFile("ZIP 파일이 아니에요(끝 레코드가 없음).");
  if (end >= 20 && buf.readUInt32LE(end - 20) === ZIP64_LOCATOR_SIG)
    throw new BadZipFile("ZIP64 형식은 지원하지 않아요.");
  const disk = buf.readUInt16LE(end + 4), cdDisk = buf.readUInt16LE(end + 6);
  const countHere = buf.readUInt16LE(end + 8), count = buf.readUInt16LE(end + 10);
  const cdSize = buf.readUInt32LE(end + 12), cdOffset = buf.readUInt32LE(end + 16);
  if (count === MAX16 || cdSize === MAX32 || cdOffset === MAX32) throw new BadZipFile("ZIP64 형식은 지원하지 않아요.");
  if (disk !== 0 || cdDisk !== 0 || countHere !== count)
    throw new BadZipFile("여러 조각으로 나눈 ZIP은 지원하지 않아요.");
  if (cdOffset + cdSize > end) throw new BadZipFile("ZIP 중앙 디렉터리가 깨졌어요.");

  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || buf.readUInt32LE(p) !== CENTRAL_SIG) throw new BadZipFile("ZIP 중앙 디렉터리가 깨졌어요.");
    const flags = buf.readUInt16LE(p + 8);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30),
          commentLen = buf.readUInt16LE(p + 32);
    if (p + 46 + nameLen + extraLen + commentLen > end) throw new BadZipFile("ZIP 중앙 디렉터리가 깨졌어요.");
    const name = decodeName(buf.subarray(p + 46, p + 46 + nameLen), flags & UTF8_FLAG);
    const entry = {
      name,
      flags,
      method: buf.readUInt16LE(p + 10),
      crc: buf.readUInt32LE(p + 16),
      compressedSize: buf.readUInt32LE(p + 20),
      size: buf.readUInt32LE(p + 24),
      offset: buf.readUInt32LE(p + 42),
      isDirectory: name.endsWith("/"),
    };
    entry.read = () => read(entry);
    if (entry.compressedSize === MAX32 || entry.size === MAX32 || entry.offset === MAX32)
      throw new BadZipFile(`${name}: ZIP64 항목은 지원하지 않아요.`);
    entries.push(entry);
    p += 46 + nameLen + extraLen + commentLen;
  }

  const byName = new Map();
  for (const e of entries)
    if (!byName.has(e.name)) byName.set(e.name, e);

  function read(target) {
    const e = typeof target === "string" ? byName.get(target) : target;
    if (!e) throw new BadZipFile(`ZIP에 ${target} 항목이 없어요.`);
    if (e.flags & 1) throw new BadZipFile(`${e.name}: 암호화된 ZIP 항목은 지원하지 않아요.`);
    if (e.offset + 30 > buf.length || buf.readUInt32LE(e.offset) !== LOCAL_SIG)
      throw new BadZipFile(`${e.name}: ZIP 항목 머리말이 깨졌어요.`);
    const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
    if (start + e.compressedSize > buf.length) throw new BadZipFile(`${e.name}: ZIP 항목이 잘렸어요.`);
    const body = buf.subarray(start, start + e.compressedSize);
    let out;
    if (e.method === STORED)
      out = body;
    else if (e.method === DEFLATED) {
      try {
        // 풀린 크기는 중앙 디렉터리 값까지만 허용한다(압축 폭탄 방지).
        out = inflateRawSync(body, {maxOutputLength: Math.max(1, e.size)});
      } catch (err) {
        throw new BadZipFile(`${e.name}: 압축을 풀 수 없어요(${err.code ?? err.message}).`);
      }
    } else
      throw new BadZipFile(`${e.name}: 지원하지 않는 압축 방식이에요(${e.method}).`);
    if (out.length !== e.size)
      throw new BadZipFile(`${e.name}: 풀린 크기가 달라요(${out.length}바이트, 기록 ${e.size}바이트).`);
    if (crc32(out) !== e.crc) throw new BadZipFile(`${e.name}: CRC가 맞지 않아요.`);
    return out;
  }

  return {
    entries,
    names: entries.map((e) => e.name),
    has: (name) => byName.has(name),
    entry: (name) => byName.get(name),
    read,
  };
}
