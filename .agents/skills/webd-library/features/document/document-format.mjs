// jwebd/1. 임의 경로를 묶거나 풀지 않는다. 작업 중 기록과 PC 전용 출력 경로도 제외한다.
import {existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync, realpathSync} from "node:fs";
import {join, extname, relative, resolve, dirname, isAbsolute} from "node:path";
import {studioModule} from "../../scripts/studio-link.mjs";

const MAX_CONTENT = 128 * 1024 * 1024;
const FILES =
    /^(?:component\.html|(?:meta|\.comments)\.json|history\/[\dT+-]+\.html|\.comment-snapshots\/[a-f0-9]{16,64}\.html|\.guidelines\/(?:current|[a-f0-9]{64}\.(?:json|html)|versions\/[\dT+-]+\.html\.json)|guideline-media\/[a-f0-9]{64}\.(?:png|jpe?g|webp|gif))$/;
const FOLDERS = ["history", ".comment-snapshots", ".guidelines", ".guidelines/versions", "guideline-media"];
const invalid = message => Object.assign(new Error(message), {status: 422, code: 1});
const MIME = new Map([
  [".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".gif", "image/gif"],
  [".webp", "image/webp"], [".svg", "image/svg+xml"], [".woff", "font/woff"], [".woff2", "font/woff2"],
  [".ttf", "font/ttf"]
]);

const ACTIVE =
    /<(?:script|iframe|frame|embed|object|base|link)\b|<meta\b[^>]*http-equiv|\s(?:on\w+|srcdoc|srcset)\s*=|javascript\s*:|@import\b/i;

/** .jwebd에 넣을 수 있는 정적 HTML인지 본다. @param {string} html @returns {boolean} */
export function isStaticHtml(html) {
  return !ACTIVE.test(html);
}

function checkHtml(html) {
  if (!isStaticHtml(html))
    throw invalid("실행 코드나 외부 문서가 포함돼 있습니다. 정적 HTML과 인라인 CSS로 열어 주세요.");
}

/** root 아래 CSS·이미지·폰트를 읽어 문서에 넣는 함수들. 합계가 128 MiB를 넘거나 root 밖을 가리키면 오류. */
function createEmbedder(root, used = 0) {
  let total = used;
  function local(value, base, isCss = false) {
    const name = decodeURIComponent(value.split(/[?#]/)[0]);
    const type = extname(name).toLowerCase();
    if ((isCss ? type !== ".css" : !MIME.has(type)) || isAbsolute(name) || /[:\\]/.test(name))
      throw invalid("CSS, 이미지와 폰트는 HTML 폴더 아래에 두거나 data URL로 넣어 주세요.");
    const path = realpathSync(resolve(base, name)), rel = relative(root, path);
    if (isAbsolute(rel) || rel === ".." || rel.startsWith("../") || rel.startsWith("..\\"))
      throw invalid("폴더 바깥 자료는 포함할 수 없습니다.");
    const info = lstatSync(path);
    total += info.size * (isCss ? 1 : 1.34);
    if (!info.isFile() || total > MAX_CONTENT) throw invalid("HTML과 포함 자료가 128 MiB를 넘습니다.");
    return {path, type, bytes: readFileSync(path)};
  }
  function embed(value, base = root) {
    if (!value || /^(?:data:(?:image|font)\/|#)/i.test(value)) return value;
    const {type, bytes} = local(value, base);
    return "data:" + MIME.get(type) + ";base64," + bytes.toString("base64");
  }
  return {local, embed};
}

const replaceUrls = (css, embed) => css.replace(
    /\burl\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, (_, quote, source) => "url(" + quote + embed(source.trim()) + quote + ")");
const replaceSources = (html, embed) => html.replace(
    /(<(?:img|image|input)\b[^>]*?\s(?:src|href|xlink:href)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (_, head, a, b, c) => head + "\"" + embed(a ?? b ?? c) + "\"");

function tagAttribute(tag, key) {
  const m = new RegExp("\\s" + key + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i").exec(tag);
  return m?.[1] ?? m?.[2] ?? m?.[3];
}

/** 같은 폴더 아래의 이미지와 폰트를 포함한다. @param {string} file @returns {string} @throws {Error} 외부 참조 */
export function importHtml(file) {
  const root = realpathSync(dirname(file));
  const {size} = lstatSync(file);
  if (size > MAX_CONTENT) throw invalid("HTML이 128 MiB를 넘습니다.");
  const {local, embed} = createEmbedder(root, size);
  let html = new TextDecoder("utf8", {fatal: true}).decode(readFileSync(file));
  html = html.replace(/<link\b[^>]*>/gi, tag => {
    const attr = key => tagAttribute(tag, key);
    if (attr("rel")?.toLowerCase() !== "stylesheet" || !attr("href")) return tag;
    const {path, bytes} = local(attr("href"), root, true);
    const css = new TextDecoder("utf8", {fatal: true}).decode(bytes);
    if (/<\/style/i.test(css)) throw invalid("스타일시트 안에 HTML이 있습니다.");
    const media = attr("media")?.replaceAll("\"", "&quot;");
    return "<style" + (media ? " media=\"" + media + "\"" : "") + ">" +
        replaceUrls(css, value => embed(value, dirname(path))) + "</style>";
  });
  checkHtml(html);
  return replaceUrls(replaceSources(html, embed), embed);
}

const IS_REMOTE = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
const IS_FONT_SHEET = /font|pretendard/i;
const IMPORT_RULE = /@import\s+(?:url\(\s*(['"]?)([^)'"]*)\1\s*\)|"([^"]*)"|'([^']*)')([^;]*)(?:;|$)/gi;
const MAX_IMPORT_DEPTH = 8;

/**
 * 이미 쓰고 있던 HTML을 문서 하나로 모은다. 폴더 안 스타일시트·그림·폰트를 넣고 외부 글꼴 스타일시트는 뺀다.
 * 원래도 읽히지 않던 파일과 외부 그림 주소는 화면이 같으므로 그대로 둔다. 스크립트 안의 글자는 건드리지 않는다.
 * @param {string} html @param {string} dir 자료를 찾을 폴더
 * @returns {{html: string, fonts: number}} fonts는 뺀 외부 글꼴 스타일시트 수
 * @throws 글꼴이 아닌 외부 스타일시트나 폴더 밖 스타일시트를 쓴다(빼면 모습이 달라진다)
 */
export function bundleHtml(html, dir) {
  const root = realpathSync(dir);
  const {local, embed} = createEmbedder(root, Buffer.byteLength(html));
  const tryEmbed = (value, base) => {
    if (IS_REMOTE.test(value)) return value;
    try {
      return embed(value, base);
    } catch {  // 원래도 보이지 않던 그림. 글자를 남겨 사용자가 찾을 수 있게 한다
      return value;
    }
  };
  let fonts = 0;
  /** 스타일시트 하나의 내용. 외부 글꼴이거나 파일이 없으면 빈 글자 */
  function sheet(href, base, depth) {
    if (IS_REMOTE.test(href)) {
      if (!IS_FONT_SHEET.test(href)) throw invalid(`외부 스타일시트를 쓰고 있습니다: ${href}`);
      fonts++;
      return "";
    }
    if (depth > MAX_IMPORT_DEPTH) throw invalid("스타일시트가 서로를 너무 깊이 불러옵니다.");
    if (!existsSync(resolve(base, decodeURIComponent(href.split(/[?#]/)[0])))) return "";
    const {path, bytes} = local(href, base, true);
    const css = new TextDecoder("utf8").decode(bytes);
    if (/<\/style/i.test(css)) throw invalid("스타일시트 안에 HTML이 있습니다.");
    return flatten(css, dirname(path), depth);
  }
  function flatten(css, base, depth) {
    const merged = css.replace(IMPORT_RULE, (_, quote, url, double, single, condition) => {
      const body = sheet((url ?? double ?? single).trim(), base, depth + 1), media = condition.trim();
      if (/\b(?:layer|supports)\b/i.test(media) && body)
        throw invalid("layer·supports를 붙인 @import는 옮길 수 없습니다.");
      return media && body ? `@media ${media} {${body}}` : body;
    });
    return replaceUrls(merged, value => tryEmbed(value, base));
  }
  function inlineLink(tag) {
    const rel = tagAttribute(tag, "rel")?.toLowerCase().split(/\s+/) ?? [], href = tagAttribute(tag, "href");
    // 아이콘·미리 연결 같은 링크는 화면에 영향이 없다.
    if (!rel.includes("stylesheet") || rel.includes("alternate") || !href) return "";
    const css = sheet(href, root, 0), media = tagAttribute(tag, "media")?.replaceAll("\"", "&quot;");
    return css ? `<style${media ? ` media="${media}"` : ""}>${css}</style>` : "";
  }
  const parts = html.split(/(<script\b[\s\S]*?<\/script\s*>)/i).map((part, index) => {
    if (index % 2) return part;
    const flat = part.replace(
                         /(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi,
                         (_, open, css, close) => open + flatten(css, root, 0) + close)
                     .replace(/<link\b[^>]*>/gi, inlineLink);
    return replaceUrls(replaceSources(flat, value => tryEmbed(value, root)), value => tryEmbed(value, root));
  });
  return {html: parts.join(""), fonts};
}

function clean(name, bytes, id) {
  if (!Buffer.isBuffer(bytes) || bytes.length > MAX_CONTENT)
    throw invalid("문서에 누락되거나 너무 큰 자료가 있습니다.");
  if (name.endsWith(".html")) checkHtml(bytes.toString("utf8"));
  if (!name.endsWith(".json")) return bytes;
  const value = JSON.parse(bytes.toString("utf8"));
  if (name === "meta.json") {
    if (typeof value?.name !== "string" || !Number.isSafeInteger(value.versions) || value.versions < 1 ||
        !/^[-+\d:T.Z]+$/.test(value.updatedAt))
      throw invalid("문서 정보가 잘못됐습니다.");
    value.id = id;
    delete value.folder;
    delete value.source;
  } else
    return bytes;
  return Buffer.from(JSON.stringify(value, null, 2) + "\n");
}

function collect(dir, id, format) {
  const blobs = new Map(), files = {};
  function walk(folder) {
    for (const entry of readdirSync(join(dir, folder), {withFileTypes: true})) {
      const name = folder ? folder + "/" + entry.name : entry.name;
      if (entry.isDirectory() && FOLDERS.includes(name)) walk(name);
      if (!entry.isFile() || !FILES.test(name)) continue;
      const data = clean(name, readFileSync(join(dir, name)), id);
      const key = format.digest(data);
      files[name] = key;
      blobs.set(key, data);
    }
  }
  walk("");
  return format.pack({schema: 1, format: "jwebd", files}, blobs);
}

function decode(bytes, id, format) {
  const {doc, blobs} = format.unpack(bytes, "jwebd");
  const files = new Map();
  if (!doc.files || typeof doc.files !== "object" || Object.keys(doc.files).length > 4096)
    throw invalid("문서 자료 목록을 확인하세요.");
  let size = 0;
  for (const [name, key] of Object.entries(doc.files)) {
    if (!FILES.test(name) || !blobs.has(key)) throw invalid("지원하지 않는 문서 자료가 있습니다.");
    const data = clean(name, blobs.get(key), id);
    size += data.length;
    if (size > 512 * 1024 * 1024) throw invalid("문서 자료 합계가 512 MiB를 넘습니다.");
    files.set(name, data);
  }
  if (!files.has("component.html") || !files.has("meta.json")) throw invalid("HTML 또는 문서 정보가 없습니다.");
  return files;
}

/** 공용 묶음 코덱으로 검증 후 작업 폴더에 푼다. @returns {Promise<object>} */
export async function documentFormat() {
  const format = await studioModule("tools/store/formats.mjs");
  const {writeDocument} = await studioModule("tools/store/document-file.mjs");
  return {
    digest: format.digest,
    encode: (dir, id) => collect(dir, id, format),
    validate: (bytes, id) => decode(bytes, id, format),
    writeDocument,
    extract(bytes, dir, id) {
      for (const [name, data] of decode(bytes, id, format)) {
        const path = join(dir, name);
        mkdirSync(dirname(path), {recursive: true});
        writeFileSync(path, data, {flag: "wx"});
      }
    }
  };
}
