// png.mjs — 의존성 없는 PNG 읽기·쓰기. 내보내기 후처리(트림·시트 배치)용.
// 읽기: PNG 표준의 색 형식·깊이 전부(회색 1·2·4·8·16, RGB 8·16, 팔레트 1·2·4·8, 회색+알파·RGBA 8·16), Adam7 비월,
//   투명색(tRNS). 16비트는 위 바이트, 1·2·4비트 회색은 0~255로 늘려 8비트 RGBA로 돌려준다.
//   읽은 이미지에는 원래 색 형식(color)과 알파 유무(alpha: 알파 채널 또는 tRNS)를 붙인다.
// 쓰기: 항상 RGBA 8비트. 줄마다 다섯 필터 중 절댓값 합이 가장 작은 것을 고른다(libpng 기본 휴리스틱과 같은 방식).
// 이미지 표현: { width, height, data: Uint8Array(width*height*4) } — 미리 곱하지 않은(straight) 알파.

import {deflateSync, inflateSync} from "node:zlib";

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = {
  0: 1,
  2: 3,
  3: 1,
  4: 2,
  6: 4
};

/** 색 형식마다 허용 깊이(PNG 표준) */
const DEPTHS = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16]
};
/** Adam7 비월 일곱 단계: [시작 x, 시작 y, x 간격, y 간격] */
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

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
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf)
    c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function createImage(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0)
    throw new RangeError(`이미지 크기가 잘못됨: ${width}×${height}`);
  return {width, height, data: new Uint8Array(width * height * 4)};
}

export function decodePng(buf) {
  buf = Buffer.from(buf);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error("PNG 파일이 아닙니다.");
  let off = 8, ihdr = null, palette = null, trns = null;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString("latin1", off + 4, off + 8);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR")
      ihdr = {
        width: body.readUInt32BE(0),
        height: body.readUInt32BE(4),
        depth: body[8],
        color: body[9],
        interlace: body[12]
      };
    else if (type === "IDAT")
      idat.push(body);
    else if (type === "PLTE")
      palette = body;
    else if (type === "tRNS")
      trns = body;
    else if (type === "IEND")
      break;
    off += 12 + len;
  }
  if (!ihdr) throw new Error("PNG에 IHDR이 없습니다.");
  const {width: w, height: h, depth, color, interlace} = ihdr;
  const ch = CHANNELS[color];
  if (!ch || !(DEPTHS[color] ?? []).includes(depth) || interlace > 1)
    throw new Error(`지원하지 않는 PNG 형식(깊이 ${depth}, 색 ${color}, 비월 ${interlace})`);
  if (color === 3 && !palette) throw new Error("팔레트 PNG에 PLTE가 없습니다.");
  const raw = inflateSync(Buffer.concat(idat));
  const bits = ch * depth, bpp = Math.max(1, bits >> 3), top = (1 << Math.min(depth, 8)) - 1;
  const img = Object.assign(createImage(w, h), {color, alpha: color === 4 || color === 6 || !!trns});
  // 투명색: 회색·RGB는 그 색 하나(원래 깊이의 값)가 투명, 팔레트는 칸마다 알파
  const key = !trns ? null :
      color === 0   ? [trns.readUInt16BE(0)] :
      color === 2   ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)] :
                      null;
  /** 줄 cur에서 i번째 표본(원래 깊이의 값) */
  const sample = (cur, i) => depth === 8 ? cur[i] :
      depth === 16                       ? (cur[2 * i] << 8) | cur[2 * i + 1] :
                                           (cur[(i * depth) >> 3] >> (8 - depth - ((i * depth) & 7))) & top;
  /** 표본 → 8비트(16비트는 위 바이트, 1·2·4비트 회색은 0~255로 늘림) */
  const to8 = v => depth === 16 ? v >> 8 : depth < 8 ? Math.round(v * 255 / top) : v;
  let pos = 0;  // raw 안 읽을 자리
  for (const [x0, y0, dx, dy] of interlace ? ADAM7 : [[0, 0, 1, 1]]) {
    const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy);
    if (pw <= 0 || ph <= 0) continue;
    const stride = Math.ceil(pw * bits / 8);
    let prev = new Uint8Array(stride);
    for (let y = 0; y < ph; y++) {
      if (pos + 1 + stride > raw.length) throw new Error("PNG 픽셀 자료가 짧습니다.");
      const f = raw[pos], line = raw.subarray(pos + 1, pos + 1 + stride), cur = new Uint8Array(stride);
      pos += stride + 1;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        let v = line[i];
        if (f === 1)
          v += a;
        else if (f === 2)
          v += b;
        else if (f === 3)
          v += (a + b) >> 1;
        else if (f === 4)
          v += paeth(a, b, c);
        else if (f !== 0)
          throw new Error(`알 수 없는 PNG 필터 ${f}`);
        cur[i] = v & 0xff;
      }
      prev = cur;
      for (let x = 0; x < pw; x++) {
        const o = ((y0 + y * dy) * w + x0 + x * dx) * 4, j = x * ch;
        if (color === 3) {
          const k = sample(cur, j);
          if (k * 3 + 2 >= palette.length) throw new Error(`팔레트 PNG의 색 번호 ${k}가 팔레트 밖입니다.`);
          img.data[o] = palette[k * 3];
          img.data[o + 1] = palette[k * 3 + 1];
          img.data[o + 2] = palette[k * 3 + 2];
          img.data[o + 3] = trns && k < trns.length ? trns[k] : 255;
        } else if (color === 0 || color === 4) {
          const g = sample(cur, j);
          img.data[o] = img.data[o + 1] = img.data[o + 2] = to8(g);
          img.data[o + 3] = color === 4 ? to8(sample(cur, j + 1)) : key && g === key[0] ? 0 : 255;
        } else {
          const r = sample(cur, j), g = sample(cur, j + 1), bl = sample(cur, j + 2);
          img.data[o] = to8(r);
          img.data[o + 1] = to8(g);
          img.data[o + 2] = to8(bl);
          img.data[o + 3] = color === 6                            ? to8(sample(cur, j + 3)) :
              key && r === key[0] && g === key[1] && bl === key[2] ? 0 :
                                                                     255;
        }
      }
    }
  }
  return img;
}

function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, "latin1");
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

export function encodePng(img, {fast = false} = {}) {
  const {width: w, height: h, data} = img;
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  const cand = Array.from({length: 5}, () => new Uint8Array(stride));
  // fast: 미리보기용. 줄마다 필터 다섯 개를 다 시험하지 않고 Paeth 하나, 압축 단계도 낮춤(픽셀은 같고 파일만 조금 큼)
  const filters = fast ? [4] : [0, 1, 2, 3, 4];
  for (let y = 0; y < h; y++) {
    const cur = data.subarray(y * stride, (y + 1) * stride);
    const prev = y ? data.subarray((y - 1) * stride, y * stride) : new Uint8Array(stride);
    let best = 0, bestSum = Infinity;
    for (const f of filters) {
      const out = cand[f];
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= 4 ? cur[i - 4] : 0, b = prev[i], c = i >= 4 ? prev[i - 4] : 0;
        const p = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
        const v = (cur[i] - p) & 0xff;
        out[i] = v;
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) {
        bestSum = sum;
        best = f;
      }
    }
    raw[y * (stride + 1)] = best;
    raw.set(cand[best], y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    SIG, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, {level: fast ? 1 : 9})), chunk("IEND", Buffer.alloc(0))
  ]);
}
