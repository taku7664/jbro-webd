// 편집기를 연 채 CLI(AI)가 같은 .jwebd를 저장하면 화면이 따라오고, 저장하지 않은 편집은 남긴다.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {fileURLToPath} from "node:url";

import {openDocument} from "../skills/webd-library/features/document/document-session.mjs";
import {reviewAction} from "../skills/webd-library/features/document/document-store.mjs";
import {connect, findBrowser, launch} from "./helpers/browser.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {cleanups} from "./helpers/cleanup.mjs";

const CLI = fileURLToPath(new URL("../skills/webd-library/scripts/library.mjs", import.meta.url));

test(
    "CLI가 저장하면 열린 편집기가 따라오고 저장하지 않은 편집은 고를 때까지 남는다",
    {skip: !findBrowser(), timeout: 90000}, async t => {
      const defer = cleanups(t);
      const root = mkdtempSync(join(tmpdir(), "webd-outside-")), home = join(root, "home");
      defer(() => rmSync(root, {recursive: true, force: true}));
      const path = join(root, "버튼.jwebd"), source = join(root, "버튼.html");
      writeFileSync(
          source, "<!doctype html><html><head><style>b{color:red}</style></head><body><b>검토</b></body></html>");
      const cli = (...args) => {
        const r = spawnSync(
            process.execPath, [CLI, ...args, "--json"],
            {encoding: "utf8", env: {...process.env, WEBD_HOME: home}});
        assert.equal(r.status, 0, r.stderr);
        return JSON.parse(r.stdout);
      };
      cli("new", source, path);
      const {thread} = cli("comments", "add", path, "--target", "b:1", "--text", "파란색으로");
      const workspace = await openDocument({source: path}, home);
      defer(() => workspace.cleanup());
      const server = await startEditor({lib: workspace.lib, id: workspace.id, workspace});
      defer(() => server.close());
      const browser = await launch(findBrowser());
      defer(() => browser.close());
      const page = await connect(browser.port);
      defer(() => page.close());
      const wait = async (fn, arg) => {
        for (let i = 0; i < 120; i++) {
          if (await page.evaluate(fn, arg)) return;
          await delay(80);
        }
        throw Error("화면 대기 시간 초과: " + fn);
      };
      const shown = color => wait(
          color =>
              document.querySelector("#frame")?.contentDocument?.querySelector("style")?.textContent.includes(color),
          color);
      await page.send("Page.navigate", {url: server.url});
      await shown("red");

      const info = cli("comments", "show", path, "--thread", thread.id);
      writeFileSync(source, info.editingHtml.replace("red", "blue"));
      cli("comments", "apply", path, "--thread", thread.id, "--text", "바꿈", "--file", source, "--base-hash",
          info.hash, "--revision", String(info.thread.revision));
      await shown("blue");
      const read = () => reviewAction(workspace.lib, workspace.id, "comments", "list").threads[0];
      assert.equal(read().state, "waiting", "코멘트 답글도 작업 사본에 들어온다");
      assert.equal(await page.evaluate(() => document.querySelector("#save").disabled), true);

      // 다시 읽는 사이에 누른 키는 받지 않고, 끝나면 쓰던 칸으로 돌아온다
      await page.evaluate(() => {
        const {fetch} = window;
        window.fetch = async (url, options) => {
          if (String(url).endsWith("/reload") && !window.releaseReload)
            await new Promise(resolve => { window.releaseReload = resolve; });
          return fetch(url, options);
        };
        document.querySelector("#frame").contentDocument.querySelector("b").click();
        document.querySelector("#tab-comments").click();
        document.querySelector("#comment-new").click();
        document.querySelector("#comment-text").focus();
      });
      await page.send("Input.insertText", {text: "앞"});
      writeFileSync(source, cli("html", path).html.replace("blue", "teal"));
      cli("save-file", path, "--file", source);
      await wait(() => Boolean(window.releaseReload));
      await page.send("Input.insertText", {text: "중간"});
      for (const type of ["keyDown", "keyUp"])
        await page.send("Input.dispatchKeyEvent", {type, key: "Delete", code: "Delete", windowsVirtualKeyCode: 46});
      assert.equal(
          await page.evaluate(
              () => document.querySelector("#frame").contentDocument.querySelectorAll("b").length +
                  document.querySelector("#comment-text").value),
          "1앞");
      await page.evaluate(() => window.releaseReload());
      await shown("teal");
      await wait(() => document.activeElement.id === "comment-text");
      await page.send("Input.insertText", {text: "뒤"});
      assert.equal(await page.evaluate(() => document.querySelector("#comment-text").value), "앞뒤");

      await page.evaluate(() => {
        document.querySelector("#tab-css").click();
        const css = document.querySelector("#css-0");
        css.focus();
        css.value += "\n/* 쓰던 편집 */";
        css.dispatchEvent(new Event("input", {bubbles: true}));
        css.blur();
      });
      await wait(() => !document.querySelector("#save").disabled);
      writeFileSync(source, cli("html", path).html.replace("teal", "green"));
      cli("save-file", path, "--file", source);
      await wait(() => !document.querySelector("#banner").hidden);
      assert.match(await page.evaluate(() => document.querySelector("#css-0").value), /teal[^]*쓰던 편집/);
      const before = readFileSync(path);
      await page.evaluate(
          () => [...document.querySelectorAll("#banner button")]
                    .find(button => button.textContent.startsWith("파일 다시 불러오기"))
                    .click());
      await shown("green");
      await wait(() => document.querySelector("#save").disabled);
      assert.deepEqual(readFileSync(path), before);

      // 다시 읽은 뒤에는 화면에서도 그대로 저장된다
      const edited = join(root, "다음.html");
      writeFileSync(edited, readFileSync(workspace.file, "utf8").replace("green", "black"));
      workspace.saveChanges({file: edited, id: workspace.id});
      assert.equal(workspace.changed(), null);
      assert.match(cli("html", path).html, /black/);
    });
