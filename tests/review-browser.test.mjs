import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { startEditor } from "../skills/webd-library/scripts/editor-server.mjs";
import { findBrowser, launch, connect, newPage } from "../skills/webd/scripts/render-check.mjs";
import { save } from "../skills/webd-library/scripts/library.mjs";

test("두 편집 창에서 첫 의견 작성 후 CSS·구조 초안 복구와 동일한 형제의 연결을 보존한다", {skip:!findBrowser(),timeout:90000}, async t => {
  const root = mkdtempSync(join(tmpdir(),"webd-two-windows-"));
  const file = join(root,"input.html"), lib = join(root,"lib"), id = "two-windows";
  writeFileSync(file,"<!doctype html><html><head><style>button{padding:4px}</style></head><body><button>확인</button><button>확인</button></body></html>");
  const {dir} = save(lib,{file,id,name:"초안 검증"});
  const original = readFileSync(join(dir,"component.html"),"utf8");
  const server = await startEditor({lib,id});
  const browser = await launch(findBrowser());
  const a = await connect(browser.port);
  const b = await connect(browser.port,{wsUrl:await newPage(browser.port)});
  t.after(async()=>{a.close(); b.close(); await browser.close(); await server.close(); rmSync(root,{recursive:true,force:true});});
  async function wait(check) {
    for (let i=0;i<100;i++) { if (await check()) return; await delay(100); }
    assert.fail("대기 시간 초과: "+check);
  }
  const ready = c=>wait(()=>c.evaluate(()=>document.querySelector("#frame")?.contentDocument?.querySelector("button")));
  for (const c of [a,b]) { await c.send("Page.navigate",{url:server.url}); await ready(c); }
  await a.evaluate(()=>{
    const frame=document.querySelector("#frame").contentDocument;
    frame.querySelector("button").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true}));
    [...document.querySelectorAll(".ctx-item")].find(b=>b.textContent.includes("맨 뒤로")).click();
    document.querySelector("#tab-css").click();
    const css=document.querySelector("#css-0");
    css.focus(); css.value+="\nbutton{color:purple}"; css.dispatchEvent(new Event("input")); css.blur();
  });
  const draftPath=join(dir,".draft.json");
  await wait(()=>{try { const draft=JSON.parse(readFileSync(draftPath,"utf8")); return draft.body && draft.styles[0].includes("purple"); } catch {return false;}});
  const draft=readFileSync(draftPath,"utf8");
  await b.evaluate(()=>{
    document.querySelector("#tab-comments").click();
    document.querySelector("#frame").contentDocument.querySelector("button").click();
    document.querySelector("#comment-text").value="첫 번째 확인 버튼";
    document.querySelector("#comment-text").dispatchEvent(new Event("input", {bubbles:true}));
    document.querySelector("#comment-add").click();
  });
  await wait(()=>b.evaluate(()=>document.querySelectorAll("#comment-list article").length===1));
  assert.equal(readFileSync(join(dir,"component.html"),"utf8"),original);
  assert.equal(readFileSync(draftPath,"utf8"),draft);
  await a.send("Page.reload");
  await wait(()=>a.evaluate(()=>[...document.querySelectorAll("#banner button")].some(b=>b.textContent==="이어서 편집")));
  await ready(a);
  await a.evaluate(()=>[...document.querySelectorAll("#banner button")].find(b=>b.textContent==="이어서 편집").click());
  await wait(()=>a.evaluate(()=>document.querySelector("#frame").contentDocument.querySelector("style")?.textContent.includes("purple")));
  await a.evaluate(()=>document.querySelector("#save").click());
  await wait(()=>a.evaluate(()=>document.querySelector("#save-choice")?.open));
  await a.evaluate(()=>document.querySelector('#save-choice button[value="new"]').click());
  await wait(()=>a.evaluate(()=>document.querySelector("#save").disabled));
  const actual=readFileSync(join(dir,"component.html"),"utf8");
  assert.match(actual,/<button>확인<\/button><button data-webd-anchor="[^"]+">확인<\/button>/);
  assert.match(actual,/purple/);
  assert.doesNotMatch(actual,/data-webd-origin/);
  assert.equal(JSON.parse(readFileSync(join(dir,"meta.json"),"utf8")).versions,2);
});

test("편집기 코멘트 → CLI 적용 → 브라우저 Before·초안·저장 모달 → 종료", {skip:!findBrowser(), timeout:90000}, async t=>{
  const root = mkdtempSync(join(tmpdir(),"webd-review-browser-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const lib = join(root,"lib"), file = join(root,"source.html"), id = "review";
  writeFileSync(file,"<!doctype html><html><head><style>button { padding: 4px; font-size: 14px; } main { height: 100px; overflow: auto; } section { padding: 32px 0 160px; }</style></head><body><main><section><button>검토 대상</button></section></main></body></html>");
  const {dir} = save(lib,{file,id,name:"코멘트 검증"});
  const read = () => readFileSync(join(dir,"component.html"),"utf8");
  const cli = (group,action,...args) => JSON.parse(execFileSync(process.execPath,["skills/webd-library/scripts/library.mjs",group,action,id,"--lib",lib,...args],{encoding:"utf8"}));
  const server = await startEditor({lib,id});
  const browser = await launch(findBrowser());
  const c = await connect(browser.port);
  await c.send("Emulation.setDeviceMetricsOverride",{width:1360,height:850,deviceScaleFactor:1,mobile:false});
  t.after(async()=>{ c.close(); await browser.close(); await server.close(); });
  const click = id => c.evaluate(id=>document.getElementById(id).click(),id);
  async function until(fn,arg) {
    const start = Date.now();
    do { if (await c.evaluate(fn,arg)) return; await delay(80); } while(Date.now()-start<8000);
    throw new Error("화면 대기 시간 초과: "+fn+" · "+await c.evaluate(()=>document.querySelector("#state")?.textContent+" / "+document.querySelector("#comment-target")?.textContent+" / "+document.querySelector("#banner")?.textContent));
  }
  await c.send("Page.enable");
  await c.send("Page.navigate",{url:server.url});
  await until(()=>document.querySelector("#frame")?.contentDocument?.querySelector("button"));
  await click("tab-comments");
  // 같은 문서에서 다른 대상 모델을 쓰는 패널을 띄워 ID, 강조 대상, 미리보기 호출을 확인한다.
  const isolated = await c.evaluate(async () => {
    const { reviewControls } = await import("/assets/review-ui.mjs");
    const { createReviewPanel } = await import("/assets/review-panel.mjs");
    const root = document.createElement("section"), comments = document.createElement("div"), versions = document.createElement("div");
    root.append(comments, versions); document.body.append(root);
    const region = { x: 4, y: 8 }, ui = reviewControls(root);
    const calls = [];
    const adapter = {
      call: async (group, action, data) => {
        calls.push([group, action, data]);
        if (group === "versions") return action === "list" ? {current:"now",total:2,files:["old"]} : {html:"snapshot-key"};
        return {hash:"1",threads:[{id:"sprite",label:"아이콘 영역",state:"pending",updated:"2026-01-01",text:"조정",replies:[]}]};
      },
      matching: () => region, selectionLabel: () => "아이콘 영역", selectedTarget: () => ({ target: region }),
      reveal: item => calls.push(["reveal",item]), preview: item => calls.push(["preview",item]),
    };
    const panel = createReviewPanel({comments,versions,adapter,ui,redraw() {},message(text) { throw Error(text); }});
    try {
      panel.show("comments"); await Promise.resolve();
      comments.querySelector("article button").click();
      const textarea = comments.querySelector("textarea");
      textarea.value = "위치 조정"; textarea.dispatchEvent(new Event("input"));
      comments.querySelector(".ui-primary").click();
      await new Promise(resolve => setTimeout(resolve, 0));
      const separate = textarea.id !== "comment-text" && document.querySelector("#comment-text").value === "";
      const selected = panel.highlighted()[0] === region;
      panel.show("versions"); await Promise.resolve();
      versions.querySelector("article button").click();
      await new Promise(resolve => setTimeout(resolve, 0));
      return separate && selected && calls.some(([group,action,data])=>group==="comments" && action==="add" && data.target===region)
        && calls.some(([action,item])=>action==="reveal" && item===region) && calls.some(([action,item])=>action==="preview" && item==="snapshot-key");
    } finally { panel.dispose(); root.remove(); }
  });
  assert.equal(isolated,true);
  async function add(text,count) {
    await c.evaluate(text=>{
      document.querySelector("#frame").contentDocument.querySelector("button").click();
      document.querySelector("#comment-text").value=text;
      document.querySelector("#comment-text").dispatchEvent(new Event("input", {bubbles:true}));
      document.querySelector("#comment-add").click();
    },text);
    await until(n=>document.querySelectorAll("#comment-list article").length===n,count);
    assert.doesNotMatch(read(),/data-webd-anchor/);
  }
  await add("좌우 여백",1);
  await add("글자 크기",2);
  await c.send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:false});
  await c.send("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"dark"}]});
  const point = await c.evaluate(()=>{
    const r=document.querySelector('[data-view="style"]').getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  });
  await c.send("Input.dispatchMouseEvent",{type:"mousePressed",...point,button:"left",clickCount:1});
  await c.send("Input.dispatchMouseEvent",{type:"mouseReleased",...point,button:"left",clickCount:1});
  await until(()=>document.body.dataset.mobilePane==="style" && document.querySelector("#comment-add").getBoundingClientRect().width>0);
  assert.equal(await c.evaluate(()=>{
    const pane=document.querySelector("#pane-comments"), primary=document.querySelector("#comment-add");
    const sample=document.createElement("span"); sample.style.color="var(--on-accent)"; pane.append(sample);
    const matches=getComputedStyle(primary).color===getComputedStyle(sample).color;
    sample.remove();
    return matches && matchMedia("(prefers-color-scheme: dark)").matches && pane.scrollWidth<=pane.clientWidth &&
      [...pane.querySelectorAll("button,select,textarea")].every(el=>el.getBoundingClientRect().right<=innerWidth);
  }),true);
  if (process.env.WEBD_REVIEW_CAPTURE) {
    const capture = await c.send("Page.captureScreenshot",{format:"png"});
    writeFileSync(process.env.WEBD_REVIEW_CAPTURE.replace(/\.png$/,"-mobile.png"),Buffer.from(capture.data,"base64"));
  }
  await c.send("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"light"}]});
  await c.send("Emulation.setDeviceMetricsOverride",{width:1360,height:850,deviceScaleFactor:1,mobile:false});
  await until(()=>document.querySelector(".ov-b.ov-comment")?.getBoundingClientRect().width>0);
  const aligned = () => {
    const frame = document.querySelector("#frame"), f = frame.getBoundingClientRect();
    const target = frame.contentDocument.querySelector("button").getBoundingClientRect();
    const box = document.querySelector(".ov-b.ov-comment")?.getBoundingClientRect();
    const scale = f.width/frame.offsetWidth;
    return box && Math.abs(box.left-f.left-target.left*scale)<2 &&
      Math.abs(box.top-f.top-target.top*scale)<2 && Math.abs(box.width-target.width*scale)<2;
  };
  await until(aligned);
  assert.equal(await c.evaluate(()=>document.querySelectorAll(".ov-m.ov-comment,.ov-p.ov-comment,.ov-c.ov-comment").length),0);
  await c.evaluate(()=>document.querySelector('.stage-tools button[aria-label="확대"]').click());
  await until(aligned);
  await c.evaluate(()=>document.querySelector("#stage").dispatchEvent(new WheelEvent("wheel",{deltaY:30,bubbles:true,cancelable:true})));
  await until(aligned);
  await c.evaluate(()=>{document.querySelector("#frame").contentDocument.querySelector("main").scrollTop=18;});
  await until(()=>document.querySelector("#frame").contentDocument.querySelector("main").scrollTop===18);
  await until(aligned);
  function apply(thread,from,to) {
    const info = cli("comments","show","--thread",thread);
    writeFileSync(file,info.editingHtml.replace(from,to));
    cli("comments","apply","--thread",thread,"--text",to+" 반영","--file",file,"--base-hash",info.hash,"--revision",String(info.thread.revision));
  }
  const threads = cli("comments","list","--state","pending","--order","asc").threads;
  apply(threads[0].id,"4px","12px");
  apply(threads[1].id,"14px","20px");
  assert.equal(cli("comments","list","--state","pending").threads.length,0);
  await until(()=>document.querySelectorAll("#comment-list small").length===2 && [...document.querySelectorAll("#comment-list small")].every(e=>e.textContent.includes("확인 대기")));
  await c.evaluate(()=>{const s=document.querySelector("#comment-order"); s.value="asc"; s.dispatchEvent(new Event("change"));});
  await until(()=>document.querySelector("#comment-list article")?.innerText.includes("좌우 여백"));
  await until(()=>document.querySelector("#frame").contentDocument.querySelector("style")?.textContent.includes("20px"));
  await c.evaluate(()=>{
    const frame = document.querySelector("#frame").contentDocument;
    frame.querySelector("button").click();
    frame.body.dispatchEvent(new KeyboardEvent("keydown",{key:"d",ctrlKey:true,bubbles:true,cancelable:true}));
  });
  await until(()=>document.querySelector("#frame").contentDocument.querySelectorAll("button").length===2);
  await click("tab-css");
  await c.evaluate(()=>{
    const input=document.querySelector("#css-0"); input.focus(); input.value+="\nbutton { color: purple; }"; input.dispatchEvent(new Event("input",{bubbles:true})); input.blur();
  });
  await until(()=>!document.querySelector("#save").disabled);
  const draftPath = join(dir,".draft.json");
  let draft;
  for (let i=0;i<60;i++) {
    try { draft=JSON.parse(readFileSync(draftPath,"utf8")); } catch {}
    if (draft?.body && draft.styles.join("").includes("purple")) break;
    await delay(100);
  }
  assert.match(draft.body,/data-webd-anchor/);
  assert.match(draft.styles.join(""),/purple/);
  await click("tab-comments");
  await until(()=>document.querySelector("#comment-list article"));
  const openReply = (text,action)=>c.evaluate(([text,action])=>{
    const card=[...document.querySelectorAll("#comment-list article")].find(e=>e.innerText.includes(text));
    [...card.querySelectorAll("button")].find(e=>e.textContent===action).click();
  },[text,action]);
  await openReply("글자 크기","변경 내역");
  await until(()=>document.querySelector("#comment-list pre:not([hidden])")?.textContent.includes("20px"));
  if (process.env.WEBD_REVIEW_CAPTURE) {
    const capture = await c.send("Page.captureScreenshot",{format:"png"});
    writeFileSync(process.env.WEBD_REVIEW_CAPTURE,Buffer.from(capture.data,"base64"));
  }
  await openReply("글자 크기","변경 전후 비교");
  await until(()=>document.querySelector("#review-preview")?.open && document.querySelector("#review-frame")?.contentDocument?.querySelector("style")?.textContent.includes("14px"));
  await until(()=>document.querySelector("#review-after-frame")?.contentDocument?.querySelector("style")?.textContent.includes("20px"));
  await c.evaluate(()=>document.querySelector('.comparison-switch [data-mode="after"]').click());
  assert.equal(await c.evaluate(()=>document.querySelector(".comparison-viewport").dataset.mode),"after");
  await c.evaluate(()=>document.querySelector('.comparison-switch [data-mode="split"]').click());
  assert.equal(await c.evaluate(()=>document.querySelector(".comparison-bar input").hidden),false);
  assert.match(await c.evaluate(()=>document.querySelector("#review-frame")?.contentDocument?.querySelector("style").textContent),/12px/);
  await c.evaluate(()=>document.querySelector('#review-preview button[value="cancel"]').click());
  assert.equal(await c.evaluate(()=>document.querySelector("#save").disabled),false);
  assert.deepEqual(JSON.parse(readFileSync(draftPath,"utf8")),draft);
  assert.equal(await c.evaluate(()=>document.querySelector("#frame").contentDocument.querySelectorAll("button").length),2);
  const count = cli("versions","list").total;
  for (const mode of ["cancel","overwrite","new"]) {
    if(mode==="new") {
      await click("tab-css");
      await c.evaluate(()=>{const el=document.querySelector("#css-0"); el.focus(); el.value+="\n/* 재저장 */"; el.dispatchEvent(new Event("input")); el.blur();});
    }
    if (mode === "overwrite") await c.evaluate(()=>document.dispatchEvent(new KeyboardEvent("keydown",{key:"s",ctrlKey:true,bubbles:true})));
    else await click("save");
    await until(()=>document.querySelector("#save-choice")?.open);
    await c.evaluate(mode=>document.querySelector('#save-choice button[value="'+mode+'"]').click(),mode);
    if(mode!=="cancel") await until(()=>document.querySelector("#save").disabled);
    assert.equal(cli("versions","list").total,count+(mode==="new"?1:0));
  }
  await click("tab-versions");
  await until(()=>document.querySelectorAll("#version-list article").length>=3);
  if (process.env.WEBD_REVIEW_CAPTURE) {
    const capture = await c.send("Page.captureScreenshot",{format:"png"});
    writeFileSync(process.env.WEBD_REVIEW_CAPTURE.replace(/\.png$/,"-versions.png"),Buffer.from(capture.data,"base64"));
  }
  assert.equal(await c.evaluate(()=>document.querySelector("#version-prune").disabled),true);
  await c.evaluate(()=>document.querySelector("#version-list article button:last-child").click());
  await until(()=>document.querySelector("#review-confirm")?.open);
  await c.send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  await c.send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  await until(()=>!document.querySelector("#review-confirm"));
  assert.equal(cli("versions","list").total,count+1);
  await c.evaluate(()=>document.querySelector("#tab-versions").focus());
  await c.send("Input.dispatchKeyEvent",{type:"keyDown",key:"ArrowLeft",code:"ArrowLeft",windowsVirtualKeyCode:37});
  await c.send("Input.dispatchKeyEvent",{type:"keyUp",key:"ArrowLeft",code:"ArrowLeft",windowsVirtualKeyCode:37});
  await until(()=>document.activeElement.id==="tab-comments" && document.activeElement.getAttribute("aria-selected")==="true");
  await openReply("좌우 여백","추가 수정 요청");
  await until(()=>document.querySelector("#review-request")?.open);
  await c.send("Input.insertText",{text:"여백 재조정"});
  await c.evaluate(()=>document.querySelector('#review-request button[value="request"]').click());
  await until(()=>document.querySelector("#comment-list").innerText.includes("여백 재조정"));
  apply(threads[0].id,"12px","16px");
  await click("tab-comments");
  await until(()=>document.querySelector("#comment-list").innerText.includes("16px 반영"));
  await openReply("좌우 여백","코멘트 닫기");
  await until(()=>document.querySelectorAll("#comment-list article").length===1);
  await c.evaluate(()=>{document.querySelector('#comment-filter [data-filter="closed"]').click();});
  await until(()=>document.querySelector("#comment-list small")?.textContent.includes("닫힘"));
  assert.equal(cli("comments","list","--state","closed").threads[0].id,threads[0].id);
  // 실제 이력을 정리한 후에도 닫힌 답글의 개별 스냅샷을 열 수 있다.
  for (let i=0;i<21;i++) {
    writeFileSync(file,read().replace("</body>","<!-- 저장 "+i+" --></body>"));
    save(lib,{file,id});
  }
  await click("tab-versions");
  await until(()=>!document.querySelector("#version-prune").disabled);
  await click("version-prune");
  await until(()=>document.querySelector("#review-confirm")?.open);
  await c.evaluate(()=>document.querySelector('#review-confirm button[value="confirm"]').click());
  await until(()=>document.querySelector("#version-prune").disabled);
  assert.equal(cli("versions","list").total,20);
  await click("tab-comments");
  await openReply("좌우 여백","변경 전후 비교");
  await until(()=>document.querySelector("#review-preview")?.open &&
    document.querySelector("#review-frame")?.contentDocument?.querySelector("style")?.textContent.includes("4px"));
  await c.evaluate(()=>document.querySelector('#review-preview button[value="cancel"]').click());
  const latest = cli("versions","list");
  await click("tab-versions");
  await until(()=>document.querySelectorAll("#version-list article").length===19);
  await c.evaluate(()=>document.querySelector("#version-list article button:last-child").click());
  await until(()=>document.querySelector("#review-confirm")?.open);
  await c.evaluate(()=>document.querySelector('#review-confirm button[value="confirm"]').click());
  await until(()=>document.querySelectorAll("#version-list article").length===18);
  assert.ok(!cli("versions","list").files.includes(latest.files[0]));
  await click("tab-comments");
  writeFileSync(file,read().replace(/<button[^>]*>검토 대상<\/button>/,""));
  save(lib,{file,id});
  await until(()=>document.querySelector("#comment-list article button")?.textContent==="대상 확인 필요");
  await openReply("좌우 여백","대상 확인 필요");
  await until(()=>document.querySelector("#review-frame")?.contentDocument?.querySelector("button")?.textContent==="검토 대상");
  const currentHash = cli("comments","list").hash;
  await until(hash=>{
    const frame=document.querySelector("#frame");
    return new URL(frame.contentWindow.location.href).searchParams.get("h") === hash &&
      frame.contentDocument.readyState === "complete" && frame.contentDocument.querySelectorAll("button").length === 1;
  },currentHash);
  await c.evaluate(()=>{
    document.querySelector('#review-preview button[value="cancel"]').click();
    document.querySelector("#frame").contentDocument.querySelector("button").click();
  });
  const beforeRebind=read();
  await openReply("좌우 여백","선택한 요소에 다시 연결");
  await until(()=>!document.querySelector("#comment-list").innerText.includes("대상 확인 필요"));
  assert.equal(cli("comments","show","--thread",threads[0].id).thread.target,"button:1");
  assert.equal(read(),beforeRebind);
});
