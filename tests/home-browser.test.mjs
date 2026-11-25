import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {save} from "../skills/webd-library/scripts/library.mjs";
import {startLibrary} from "../skills/webd-library/scripts/editor-server.mjs";
import {findBrowser, launch, connect} from "../skills/webd/scripts/render-check.mjs";

test("홈에서 폴더 관리와 필터를 마우스·키보드로 사용한다", {skip:!findBrowser(),timeout:60000}, async t => {
  const root = mkdtempSync(join(tmpdir(),"webd-home-qa-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const file = join(root,"preset.html");
  for (const [id,name,kind] of [["tile","카드","component"],["mark","마크","pattern"]]) {
    writeFileSync(file,"<div>"+name+"</div>");
    save(join(root,"lib"),{file,id,name,kind,tags:id});
  }
  const server = await startLibrary({lib:join(root,"lib")});
  const browser = await launch(findBrowser());
  const c = await connect(browser.port);
  t.after(async()=>{c.close(); await browser.close(); await server.close();});
  const viewport = width => c.send("Emulation.setDeviceMetricsOverride",{width,height:820,deviceScaleFactor:1,mobile:false});
  const key = async (key,code=key) => {
    for(const type of ["keyDown","keyUp"]) await c.send("Input.dispatchKeyEvent",{type,key,code,text:type==="keyDown" && key==="Enter" ? "\r" : "",windowsVirtualKeyCode:{Enter:13,Escape:27}[key]});
  };
  async function wait(fn,arg) {
    for(let i=0;i<80;i++){ if(await c.evaluate(fn,arg).catch(()=>false)) return; await delay(50); }
    assert.fail("대기 실패 " + fn + " " + (arg || ""));
  }
  async function click(selector,label,button="left") {
    const point = await c.evaluate(([selector,label])=>{
      const el = [...document.querySelectorAll(selector)].find(e=>e.getClientRects().length && (!label || e.textContent.trim().startsWith(label)));
      if (!el) throw Error("항목 없음 "+selector+" "+label);
      el.scrollIntoView({block:"nearest"});
      const r=el.getBoundingClientRect();
      return {x:r.left+r.width/2,y:r.top+r.height/2};
    },[selector,label]);
    for(const type of ["mouseMoved","mousePressed","mouseReleased"]) await c.send("Input.dispatchMouseEvent",{type,...point,button,clickCount:1});
  }
  const folder = () => click(".mb-top","폴더");
  const action = label => click(".mb-item",label);
  const title = label => wait(label=>document.querySelector("#result-title")?.textContent===label,label);
  await viewport(1360); await c.send("Page.enable"); await c.send("Page.navigate",{url:server.url});
  await title("모든 프리셋");
  await folder(); await action("새 폴더");
  await wait(()=>document.activeElement.id==="tree-edit-input");
  await c.send("Input.insertText",{text:"작업"}); await key("Enter"); await title("작업");
  await click(".tree-btn","작업","right"); await action("폴더 이름 바꾸기");
  await c.send("Input.insertText",{text:"검토"}); await key("Enter"); await title("검토");
  await click("#studio-home");
  await click(".item[data-id=mark] .sel"); await folder(); await action("선택 항목 폴더로"); await action("검토");
  await wait(()=>document.querySelector("#toast")?.textContent.includes("옮겼습니다"));
  await click(".tree-btn","검토"); assert.deepEqual(await c.evaluate(()=>[...document.querySelectorAll(".item")].map(e=>e.dataset.id)),["mark"]);
  await click(".tree-btn","검토","right");
  const confirmed=c.once("Page.javascriptDialogOpening").then(()=>c.send("Page.handleJavaScriptDialog",{accept:true}));
  await action("폴더 지우기"); await confirmed; await title("모든 프리셋");
  await wait(()=>document.querySelectorAll(".item").length===2);
  for(const width of [1360,390]){
    await viewport(width); await click("#studio-home");
    const top=await c.evaluate(()=>document.querySelector("#result-title").getBoundingClientRect().top);
    await click("#filter-toggle");
    await wait(()=>document.querySelector("#filter-toggle").getAttribute("aria-expanded")==="true");
    assert.equal(await c.evaluate(()=>document.querySelector("#result-title").getBoundingClientRect().top),top);

    await key("Escape");
    await wait(()=>document.querySelector("#filter-fields").getClientRects().length===0 && document.activeElement.id==="filter-toggle");
    await key("Enter");
    await wait(()=>document.activeElement.id==="kind");
    await click("#kind"); await click("#kind option[value=pattern]");
    await wait(()=>document.querySelectorAll(".item").length===1 && document.querySelector(".item").dataset.id==="mark");
    await click("#tag"); await click('#tag option[value="tile"]');
    await wait(()=>!!document.querySelector(".empty"));
    await click("#period-mode"); await click('#period-mode option[value="custom"]');
    await wait(()=>document.querySelector("#from").getClientRects().length>0);
    if(process.env.WEBD_HOME_CAPTURE) writeFileSync(join(process.env.WEBD_HOME_CAPTURE,"webd-filter-"+width+".png"),Buffer.from((await c.send("Page.captureScreenshot")).data,"base64"));
    await click("#q"); await wait(()=>document.querySelector("#filter-fields").getClientRects().length===0);
    await click("#studio-home"); await wait(()=>document.querySelectorAll(".item").length===2);
  }
  await viewport(1360);
  await click(".item[data-id=mark] .sel");
  await click(".item[data-id=mark] .name a",null,"right");
  await action("묶음 시트");
  await wait(()=>document.activeElement.id==="atlas-name");
  await key("Escape");
  await wait(()=>document.querySelector("#atlas").hidden);
  assert.equal(await c.evaluate(()=>document.querySelectorAll(".item.is-selected").length),1);

});
