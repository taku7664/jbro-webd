// 카드 보기 썸네일: fileThumbnail()은 .jwebd를 저장한 화면 크기로 그린다.
import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

import {openDocument} from "../skills/webd-library/features/document/document-session.mjs";
import {findBrowser} from "./helpers/browser.mjs";
import {fileThumbnail} from "../skills/webd-library/scripts/studio-entry.mjs";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";

const {decodePng} = await studioModule("tools/image/png.mjs");
const {closeSnapshots} = await studioModule("tools/browser/snapshot.mjs");

test(
    "fileThumbnail()은 .jwebd를 저장한 화면 크기로 그리고 HTML은 그리지 않는다",
    {skip: findBrowser() ? false : "Chrome·Edge 없음", timeout: 60000}, async t => {
      const root = mkdtempSync(join(tmpdir(), "webd-thumb-"));
      t.after(async () => {
        await closeSnapshots();
        rmSync(root, {recursive: true, force: true});
      });
      const create = async (color, viewport) => {
        const source = join(root, color + ".html"), path = join(root, color + ".jwebd");
        writeFileSync(source, `<!doctype html><html><body style="margin:0;background:${color}"></body></html>`);
        const document = await openDocument({source, metadata: {viewport}}, join(root, "home"));
        document.commit({path});
        document.cleanup();
        return decodePng(await fileThumbnail({path}));
      };
      const {width, height, data} = await create("red", "200x100");
      assert.deepEqual([width, height], [200, 100]);
      assert.deepEqual([...data.subarray((80 * width + 100) * 4, (80 * width + 100) * 4 + 4)], [255, 0, 0, 255]);
      const wide = await create("blue", "2400x600");
      assert.deepEqual([wide.width, wide.height], [1024, 256], "긴 변 1024px를 넘으면 줄여 찍는다");
      assert.equal(fileThumbnail({path: join(root, "red.html")}), null);
    });
