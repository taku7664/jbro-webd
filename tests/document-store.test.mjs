// 작업 폴더에 문서를 저장하고 버전을 남기는 규칙. 실행: node --test tests/document-store.test.mjs
import {test, after} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {detectBackground, ensureDocument, localIso, save, slugify} from "../skills/webd-library/features/document/document-store.mjs";

const work = mkdtempSync(join(tmpdir(), "webd-lib-test-"));
after(() => rmSync(work, {recursive: true, force: true}));

let n = 0;
const freshLib = () => join(work, `lib${n++}`);
const part = (html) => {
  const p = join(work, `part${n++}.html`);
  writeFileSync(p, html);
  return p;
};

test("조각을 저장하면 단독 문서로 감싸고 meta를 만든다", () => {
  const lib = freshLib();
  const r = save(lib, {
    file: part("<button class=\"b\">구독</button>"),
    name: "Subscribe Button",
    category: "button",
    tags: "cta, 초록",
    desc: "초록 CTA"
  });
  assert.match(r.meta.id, /^\d{8}-subscribe-button$/);
  const html = readFileSync(join(lib, r.meta.id, "component.html"), "utf8");
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<button class="b">구독<\/button>/);
  assert.deepEqual(r.meta.tags, ["cta", "초록"]);
  assert.equal(r.meta.createdAt, r.meta.updatedAt);
  assert.match(r.meta.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
});

test("완성된 문서는 그대로 저장한다", () => {
  const doc = "<!doctype html><html><head></head><body><p>x</p></body></html>";
  assert.equal(ensureDocument(doc, "t"), doc);
});

test("button 저장은 상태 비교 화면을 거절하고 폴더를 만들지 않는다", () => {
  const lib = freshLib();
  const file = part(
      "<main><h1>슬롯 상태</h1><figure><button>기본</button></figure><figure><button disabled>호버</button></figure></main>");
  assert.throws(() => save(lib, {file, name: "슬롯 버튼", category: "button"}), /컨트롤 하나/);
  assert.equal(existsSync(lib), false);
});

test("button 저장은 조작 컨트롤 하나면 글자·장식 요소를 함께 허용하고, 컨트롤이 둘 이상이거나 없으면 거절한다", () => {
  const lib = freshLib();
  const allowed = [
    "<div style=\"padding: 12px\"><a href=\"/help\" data-note=\"<button>\"><svg aria-hidden=\"true\"><path d=\"M0 0\"/></svg>도움말</a></div>",
    "<style>button::before {content:\"<button>\"}</style><!-- <button> --><button><span>확인</span></button><script>const example = \"<button>\";</script>",
    "<button>확인</button><p>상태 안내</p>",
    "<button>확인</button><p>본문 밖 설명</p></button>",
    // 편집기에서 장식·라벨을 덧붙인 슬롯 버튼
    "<button class=\"slot\"><span class=\"art\"><span class=\"plate\"></span><span class=\"bar\"></span></span></button><div class=\"label\"><span>장비 무게</span></div><span class=\"badge\" aria-hidden=\"true\">3</span>",
    "<div class=\"cta\"><input type=\"submit\" value=\"보내기\"><small>무료</small></div>",
    "<div role=\"button\" tabindex=\"0\">역할 버튼</div><p>설명</p>",
  ];
  for (const [i, html] of allowed.entries()) {
    assert.equal(save(lib, {file: part(html), name: `허용 ${i}`, category: "button"}).meta.category, "button", html);
  }
  for (
      const html of
          ["<main><h1>슬롯 상태</h1><figure><button>기본</button></figure><figure><button disabled>호버</button></figure></main>",
           "<button>기본</button><button hidden>선택</button>",
           "<button>확인<input type=\"text\"></button>",
           "<button>확인<span role=\"button\" tabindex=\"0\">다른 조작</span></button>",
           "<button>확인</button><a href=\"/x\">더 보기</a>",
           "<label>이름 <input type=\"text\"></label>",
           "<a data-note=\"href=/demo\">조작 불가</a>",
           "<p>컨트롤 없는 설명</p>",
           "<template><button>견본</button></template>",
           "<div hidden><button>숨김</button></div>",
           "<div aria-hidden=\"true\"><span><button>숨김</button></span></div>",
  ]) {
    assert.throws(() => save(lib, {file: part(html), name: "예제", category: "button"}), /컨트롤 하나/, html);
  }
  const menu = "<nav aria-label=\"분류\"><button>무기</button><button>장비</button></nav>";
  assert.equal(save(lib, {file: part(menu), name: "분류 메뉴", category: "nav"}).meta.category, "nav");
  assert.equal(readdirSync(lib).length, allowed.length + 1);
});

test("스프라이트 PNG와 HTML로 이름만 바꾼 바이너리는 등록하지 않는다", () => {
  const lib = freshLib();
  const png = join(work, "sprite-sheet.png");
  const renamed = join(work, "sprite-sheet.html");
  const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  writeFileSync(png, header);
  writeFileSync(renamed, header);
  assert.throws(() => save(lib, {file: png, name: "Sprite Sheet"}), /별도 산출물/);
  assert.throws(() => save(lib, {file: renamed, name: "Sprite Sheet"}), /UTF-8 HTML/);
  assert.equal(existsSync(lib), false);
});

test("button 갱신 거절은 기존 HTML·메타·이력을 보존한다", () => {
  const lib = freshLib();
  const first = save(lib, {file: part("<button>확인</button>"), name: "확인", category: "button"});
  const paths = [join(first.dir, "component.html"), join(first.dir, "meta.json")];
  const before = paths.map(p => readFileSync(p, "utf8"));
  const invalid = part("<button>기본</button><button>눌림</button>");
  assert.throws(() => save(lib, {id: first.meta.id, file: invalid}), /컨트롤 하나/);
  assert.deepEqual(paths.map(p => readFileSync(p, "utf8")), before);
  assert.equal(existsSync(join(first.dir, "history")), false);
  const next = save(lib, {id: first.meta.id, file: part("<input type=submit value=확인>")});
  assert.equal(next.meta.versions, 2);
  assert.equal(readdirSync(join(first.dir, "history")).length, 1);
});

test("같은 이름이면 id 뒤에 번호가 붙는다", () => {
  const lib = freshLib();
  const a = save(lib, {file: part("<p>a</p>"), name: "Hero"});
  const b = save(lib, {file: part("<p>b</p>"), name: "Hero"});
  assert.notEqual(a.meta.id, b.meta.id);
  assert.match(b.meta.id, /-2$/);
});

test("슬러그: 한글은 남기고 기호는 하이픈, 남는 게 없으면 component", () => {
  assert.equal(slugify("로스팅 곡선 히어로"), "로스팅-곡선-히어로");
  assert.equal(slugify("Roast Curve 2"), "roast-curve-2");
  assert.equal(slugify("초록 CTA 버튼!"), "초록-cta-버튼");
  assert.equal(slugify("★☆"), "component");
});

test("id로 다시 저장하면 createdAt 유지, history에 이전 버전, versions 증가", async () => {
  const lib = freshLib();
  const first = save(lib, {file: part("<p>v1</p>"), name: "Pricing", category: "table"});
  await new Promise((r) => setTimeout(r, 1100));
  const second = save(lib, {file: part("<p>v2</p>"), id: first.meta.id, desc: "고친 버전"});
  assert.equal(second.updated, true);
  assert.equal(second.meta.createdAt, first.meta.createdAt);
  assert.notEqual(second.meta.updatedAt, first.meta.updatedAt);
  assert.equal(second.meta.versions, 2);
  assert.equal(second.meta.name, "Pricing");
  assert.equal(second.meta.category, "table");
  const hist = readdirSync(join(lib, first.meta.id, "history"));
  assert.equal(hist.length, 1);
  assert.match(readFileSync(join(lib, first.meta.id, "history", hist[0]), "utf8"), /v1/);
  assert.match(readFileSync(join(lib, first.meta.id, "component.html"), "utf8"), /v2/);
});

test("쓸 수 없는 분류와 화면 크기는 오류", () => {
  assert.throws(() => save(freshLib(), {file: part("<p/>"), name: "x", category: "widget"}));
  assert.throws(() => save(freshLib(), {file: part("<p/>"), name: "x", viewport: "big"}));
});

test(
    "localIso는 시간대 오프셋을 붙인다",
    () => { assert.match(localIso(new Date(2026, 10, 9, 8, 5, 3)), /^2026-11-09T08:05:03[+-]\d{2}:\d{2}$/); });

// ---------- 원본 배경 ----------

test("detectBackground: body 배경, 토큰 풀기, @media 무시, 인라인 우선, 없으면 null", () => {
  const doc = (css, body = "<body>") =>
      `<!doctype html><html><head><style>${css}</style></head>${body}<p>x</p></body></html>`;
  assert.equal(
      detectBackground(doc(":root{--color-bg:#DCC9A6} body{margin:0;background:var(--color-bg);color:#000}")),
      "#DCC9A6");
  assert.equal(
      detectBackground(
          doc("body{background-color:rgb(1, 2, 3)} @media (prefers-color-scheme: dark){body{background:#000}}")),
      "rgb(1, 2, 3)");
  assert.equal(detectBackground(doc("body{background:#fff url(a.png) no-repeat}")), "#fff url(a.png) no-repeat");
  assert.equal(detectBackground(doc("body{background:linear-gradient(#000, #fff)}")), "linear-gradient(#000, #fff)");
  assert.equal(detectBackground(doc("html{background:Ivory}")), "ivory");
  assert.equal(detectBackground(doc("body{background:var(--nope, #123456)}")), "#123456");
  assert.equal(detectBackground(doc("body{background:#111}", "<body style=\"background: #abcdef\">")), "#abcdef");
  assert.equal(detectBackground(doc("body{color:red}")), null);
  assert.equal(detectBackground(doc("body{background:transparent}")), null);
  assert.equal(detectBackground("<p>조각</p>"), null);
});

test("save는 meta.background를 기록하고, 다시 저장하면 새 HTML 기준으로 바꾼다", () => {
  const lib = freshLib();
  const a = save(lib, {file: part("<style>body{background:#DCC9A6}</style><p>a</p>"), name: "Bg"});
  assert.equal(a.meta.background, "#DCC9A6");
  assert.equal(JSON.parse(readFileSync(join(lib, a.meta.id, "meta.json"), "utf8")).background, "#DCC9A6");
  const b = save(lib, {file: part("<p>b</p>"), id: a.meta.id});
  assert.equal(b.meta.background, null);
});
