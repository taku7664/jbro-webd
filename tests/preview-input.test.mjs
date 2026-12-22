import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, readFileSync, rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {setTimeout as delay} from "node:timers/promises";
import {save} from "../skills/webd-library/features/document/document-store.mjs";
import {startEditor} from "../skills/webd-library/scripts/editor-server.mjs";
import {launch, findBrowser, connect} from "./helpers/browser.mjs";
import {runAll} from "./helpers/cleanup.mjs";

const HTML = `<!doctype html><html lang="ko"><meta charset="utf-8"><style>
body{background:#172020;color:#fff;margin:30px}button,input{min-width:60px;min-height:44px;margin:10px}
button{outline:none}button:hover{background:#345}button:active{transform:translateY(1px)}button:focus-visible{outline:3px solid gold}
button:disabled{opacity:.4}.group:focus-within{border:2px solid gold}input:checked{accent-color:gold}
</style><body><div class="group"><button id="a" aria-current="true"><span>A</span></button><button id="b"><span>B</span></button><button id="off" disabled>잠김</button><input id="check" type="checkbox"></div>
<fieldset disabled><button id="field-off">잠김</button></fieldset><a id="link" href="/leave">링크</a>
<form><button id="submit">전송</button></form><script>
window.events=[];window.selected='a';window.clicks=0;
for(const type of ['pointerover','pointermove','pointerdown','mousedown','pointerup','mouseup','click','focusin','pointercancel']) document.addEventListener(type,e=>{events.push([type,e.target.id||e.target.parentElement?.id]);if(e.target.closest('button')&&['pointermove','focusin'].includes(type)){selected=e.target.closest('button').id}if(type==='click'&&e.target.closest('button')){clicks++;const n=document.createElement('canvas');n.className='burst';e.target.closest('button').append(n);setTimeout(()=>n.remove(),150)}});
</script></body></html>`;

test(
    "편집기 실제 입력: 단일 대상·포커스·누름/클릭·복구·저장 격리", {skip: !findBrowser(), timeout: 45000}, async () => {
      const work = mkdtempSync(join(tmpdir(), "webd-preview-input-"));
      let server, browser, cdp;
      try {
        const file = join(work, "fixture.html"), lib = join(work, "library");
        writeFileSync(file, HTML);
        const {meta: saved} = save(lib, {file, name: "입력 검사", category: "section"});
        server = await startEditor({lib, id: saved.id, port: 0});
        browser = await launch(findBrowser());
        cdp = await connect(browser.port);
        await cdp.send("Page.enable");
        await cdp.send("Emulation.setFocusEmulationEnabled", {enabled: true});
        await cdp.send(
            "Emulation.setDeviceMetricsOverride", {width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false});
        const loaded = cdp.once("Page.loadEventFired");
        await cdp.send("Page.navigate", {url: server.url});
        await loaded;
        const waitFor = async fn => {
          for (let i = 0; i < 100; i++) {
            if (await cdp.evaluate(fn)) return;
            await delay(30)
          }
          assert.fail("편집기 준비 시간 초과")
        };
        await waitFor(() => document.querySelector("[data-key=\"focus-visible\"]"));
        const press = async selector => {
          const p = await cdp.evaluate(s => {
            const r = document.querySelector(s).getBoundingClientRect();
            return {
              x: r.x + r.width / 2, y: r.y + r.height / 2
            }
          }, selector);
          await cdp.send("Input.dispatchMouseEvent", {type: "mousePressed", button: "left", clickCount: 1, ...p});
          await cdp.send("Input.dispatchMouseEvent", {type: "mouseReleased", button: "left", clickCount: 1, ...p});
        };
        const state = key => press(`[data-key="${key}"]`);
        const snap = () => cdp.evaluate(() => {
          const d = document.querySelector("#frame").contentDocument, w = d.defaultView;
          return {
            marked: [...d.querySelectorAll("button[data-webd-hover]")].map(e => e.id), focus: d.activeElement.id,
                selected: w.selected, clicks: w.clicks, events: w.events, burst: d.querySelectorAll(".burst").length,
                off: d.querySelector("#off").disabled
          }
        });
        await state("hover");
        let s = await snap();
        assert.deepEqual(s.marked, ["a"]);
        assert.equal(s.selected, "a");
        assert.ok(s.events.some(e => e[0] === "pointermove"));
        await state("normal");
        await cdp.evaluate(() => document.querySelector("#frame").contentDocument.querySelector("#b span").click());
        await state("focus-visible");
        s = await snap();
        assert.equal(s.focus, "b", JSON.stringify({...s, events: s.events.slice(-12)}));
        assert.equal(s.selected, "b", JSON.stringify({...s, events: s.events.slice(-12)}));
        assert.equal(s.clicks, 0, "포커스는 클릭을 실행하지 않음");
        assert.equal(
            await cdp.evaluate(() => {
              const d = document.querySelector("#frame").contentDocument;
              return d.defaultView.getComputedStyle(d.querySelector("#b")).outlineWidth
            }),
            "3px");
        await state("active");
        s = await snap();
        assert.deepEqual(s.marked, ["b"]);
        assert.equal(s.clicks, 0);
        assert.ok(s.events.some(e => e[0] === "pointerdown" && e[1] === "b"));
        assert.equal(
            await cdp.evaluate(() => {
              const d = document.querySelector("#frame").contentDocument;
              return d.defaultView.getComputedStyle(d.querySelector("#b")).outlineStyle
            }),
            "none", "마우스 누름에 키보드 포커스 링을 강제하지 않음");
        await state("normal");
        s = await snap();
        assert.equal(s.clicks, 0);
        assert.ok(s.events.some(e => e[0] === "pointercancel"));
        assert.deepEqual(s.marked, []);
        await cdp.evaluate(() => document.querySelector("[data-action=\"replay-click\"]").click());
        s = await snap();
        assert.equal(s.clicks, 1);
        assert.equal(s.burst, 1, "JS 클릭 효과 실행");
        assert.equal(s.selected, "b");
        const types = s.events.filter(e => e[1] === "b").map(e => e[0]);
        assert.ok(types.lastIndexOf("pointerdown") < types.lastIndexOf("pointerup"));
        assert.ok(types.lastIndexOf("pointerup") < types.lastIndexOf("click"));
        await delay(200);
        assert.equal((await snap()).burst, 0);
        await state("focus-visible");
        await cdp.send("Input.dispatchKeyEvent", {type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9});
        await cdp.send("Input.dispatchKeyEvent", {type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9});
        assert.equal((await snap()).focus, "check", "미리보기 뒤 Tab은 다음 활성 컨트롤로 이동");
        assert.equal(
            await cdp.evaluate(() => document.querySelector("[data-key=\"normal\"]").getAttribute("aria-checked")),
            "true");
        assert.equal(
            await cdp.evaluate(
                () => document.querySelector("#frame")
                          .contentDocument.querySelectorAll("[data-webd-focus-visible]")
                          .length),
            0);
        const savedBefore = readFileSync(join(lib, saved.id, "component.html"), "utf8");
        assert.equal(savedBefore, HTML, "상태 미리보기가 저장 원문을 바꾸지 않음");
        await cdp.evaluate(() => {
          document.querySelector("#tab-css").click();
          const t = document.querySelector("#css-0");
          t.value += "\n#b{color:rgb(1, 2, 3)}";
          t.dispatchEvent(new Event("input", {bubbles: true}));
        });
        await cdp.evaluate(() => document.querySelector("[data-action=\"reset-preview\"]").click());
        await waitFor(
            () => document.querySelector("#frame").contentWindow.clicks === 0 &&
                document.querySelector("[data-key=\"focus-visible\"]"));
        s = await snap();
        assert.equal(s.selected, "a");
        assert.equal(s.clicks, 0);
        assert.equal(s.off, true);
        assert.equal(
            await cdp.evaluate(() => {
              const d = document.querySelector("#frame").contentDocument;
              return d.defaultView.getComputedStyle(d.querySelector("#b")).color
            }),
            "rgb(1, 2, 3)", "초기화 뒤 저장하지 않은 CSS 유지");
        assert.equal(readFileSync(join(lib, saved.id, "component.html"), "utf8"), HTML);
        await cdp.evaluate(() => document.querySelector("[data-mode=\"view\"]").click());
        // 공용 입력 모듈의 경계: 잠김, 선택한 아이콘, focus-within, 체크 상태와 복구.
        const edges = await cdp.evaluate(async () => {
          const {createPreviewInput} = await import("/assets/preview-input.mjs");
          const d = document.querySelector("#frame").contentDocument, c = createPreviewInput(d),
                token = name => [{kind: "pseudo", name, owners: ["*"]}];
          let submitted = 0;
          d.querySelector("form").addEventListener("submit", () => submitted++);
          const href = d.location.href;
          c.click(d.querySelector("#link"));
          c.click(d.querySelector("#submit"));
          const guarded = d.location.href === href && submitted === 1;
          const off = c.click(d.querySelector("#off")), field = c.click(d.querySelector("#field-off"));
          c.apply(token("focus-within"), d.querySelector(".group"));
          const inside = d.activeElement.id;
          c.clear();
          c.apply(token("checked"), d.querySelector("#check"));
          const checked = d.querySelector("#check").checked;
          c.clear();
          const restored = !d.querySelector("#check").checked;
          c.apply(token("disabled"), d.querySelector("#b"));
          const disabled = d.querySelector("#b").disabled;
          c.clear();
          const enabled = !d.querySelector("#b").disabled;
          c.apply(token("hover"), d.querySelector("#b"));
          d.querySelector("#b").remove();
          c.clear();
          c.dispose();
          return {
            guarded,
            blocked: off === null && field === null,
            inside,
            checked,
            restored,
            disabled,
            enabled,
            markers: d.querySelectorAll("[data-webd-hover],[data-webd-active],[data-webd-focus]").length
          };
        });
        assert.deepEqual(edges, {
          guarded: true,
          blocked: true,
          inside: "a",
          checked: true,
          restored: true,
          disabled: true,
          enabled: true,
          markers: 0
        });
      } finally {
        await runAll([
          () => cdp?.close(), () => browser?.close(), () => server?.close(),
          () => rmSync(work, {recursive: true, force: true})
        ]);
      }
    });
