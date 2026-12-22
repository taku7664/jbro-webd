// 홈 화면: 가상 폴더가 카드와 왼쪽 트리에 함께 보이고, 폴더를 열면 그 안 문서 카드와 썸네일이 나온다.
// 카드로 연 편집기는 혼자 떠도 메뉴가 있고, 라이브러리 안 다른 문서(마스터)를 새 편집기로 열 수 있다.
import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";

import {findBrowser, launch, connect} from "./helpers/browser.mjs";
import {startHome} from "../skills/webd-library/scripts/home-server.mjs";
import {blankDocument} from "../skills/webd-library/features/document/document-session.mjs";
import {addFolder, moveDocuments} from "../skills/webd-library/features/library/library-folders.mjs";

test("홈에서 가상 폴더를 열고 문서를 편집기로 연다", {timeout: 150000}, async t => {
  if (!findBrowser()) return t.skip("Chrome 또는 Edge가 없습니다.");
  const root = mkdtempSync(join(tmpdir(), "webd-home-ui-"));
  const before = process.env.WEBD_HOME;
  process.env.WEBD_HOME = join(root, "home");
  const lib = join(root, "라이브러리");
  const home = await startHome({lib});
  const browser = await launch(findBrowser());
  t.after(async () => {
    await browser.close();
    await home.close();
    if (before === undefined) delete process.env.WEBD_HOME;
    else process.env.WEBD_HOME = before;
    rmSync(root, {recursive: true, force: true});
  });
  await blankDocument(join(lib, "로고.jwebd"));
  await blankDocument(join(lib, "버튼.jwebd"));
  addFolder(lib, "브랜드");
  moveDocuments(lib, ["로고.jwebd"], "브랜드");
  writeFileSync(join(root, "밖.jwebd"), "x");

  const page = await connect(browser.port);
  const errors = [];
  page.on("Runtime.exceptionThrown", ({exceptionDetails}) => errors.push(exceptionDetails.text));
  await page.send("Runtime.enable");
  await page.send("Emulation.setDeviceMetricsOverride", {width: 1280, height: 800, deviceScaleFactor: 1, mobile: false});
  await page.send("Page.navigate", {url: home.url});
  async function wait(fn, arg) {
    for (let i = 0; i < 200; i++) {
      const value = await page.evaluate(fn, arg);
      if (value) return value;
      await delay(60);
    }
    assert.fail(`기다린 조건이 오지 않았습니다: ${fn} ${errors.join(", ")}`);
  }
  const tiles = () => [...document.querySelectorAll(".ui-tile")].map(t => t.dataset.kind + ":" + t.textContent.trim());
  assert.deepEqual(await wait(() => {
    const list = [...document.querySelectorAll(".ui-tile")].map(t => t.dataset.kind + ":" + t.textContent.trim());
    return list.length === 2 && list;
  }), ["folder:브랜드", "file:버튼"]);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#side-tree .tree-name")].map(n => n.textContent)),
                   ["WebD 라이브러리", "브랜드"]);
  await page.evaluate(() => [...document.querySelectorAll(".ui-tile")].find(t => t.dataset.kind === "folder").click());
  await wait(() => document.querySelector(".ui-tile")?.textContent.trim() === "로고");
  assert.deepEqual(await page.evaluate(tiles), ["file:로고"]);
  await wait(() => document.querySelector(".ui-tile-picture img")?.naturalWidth > 0);

  // 편집기: 카드가 쓰는 열기 API로 주소를 받아 들어간다(새 창 대신 같은 탭)
  const {url} = await page.evaluate(async () =>
      (await fetch("/api/docs/open", {method: "POST", headers: {"content-type": "application/json"},
                                       body: JSON.stringify({rel: "로고.jwebd"})})).json());
  await page.send("Page.navigate", {url});
  await wait(() => document.querySelector("#name")?.textContent === "로고" &&
                   document.querySelectorAll("#menubar .mb-top").length > 0);
  const open = (path) => page.evaluate(async path => {
    const r = await fetch(`/api/${location.pathname.split("/")[2]}/open-file`,
                          {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({path})});
    return {status: r.status, url: (await r.json()).url};
  }, path);
  const other = await open(join(lib, "버튼.jwebd"));
  assert.equal(other.status, 200);
  assert.notEqual(other.url, url);
  assert.equal((await open(join(root, "밖.jwebd"))).status, 404);
  assert.deepEqual(errors, []);
});
