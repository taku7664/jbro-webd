// extract-panel.mjs — 토큰 탭 "토큰 뽑기": 이 문서 CSS(와 고른 이미지의 색)에서 비슷한 값을 묶은 토큰 후보를 보여 주고,
// 고른 후보를 라이브러리 토큰으로 더한 뒤 문서 값을 var()로 바꾼다. 문서를 바꾸는 것은 되돌리기 한 칸이다(더한 토큰은 남는다).
// CLI tokens extract와 같은 token-extract.mjs + tools/tokens/extract.mjs를 쓴다.
import {toast} from "/kit/feedback.mjs";
import {icon} from "/kit/icons.mjs";
import {studioElement as el, studioIconButton} from "/kit/studio-ui.mjs";
import * as extract from "/tools/tokens/extract.mjs";
import * as lint from "/tools/tokens/lint.mjs";
import {extractFromStyles, replaceExtracted} from "./token-extract.mjs";

const modules = {
  lint,
  extract
};
const quiet = {
  class: "ui-icon-quiet ui-icon-compact"
};
const cssName = path => "--" + path.split(".").join("-");
// 두 곳 이상에서 쓴 값만 처음부터 고른다. 한 번 쓴 값은 토큰으로 만들 이유가 약하다.
const PICK_FROM = 2;

/**
 * @param {{styles: () => string[], tokens: () => {list: object[], allow: string[]}|null,
 *          apply: (next: string[], kind: string, count: number) => void,
 *          api: (path: string, opt?: object) => Promise<Response>, refresh: () => Promise<unknown>}} doc
 *   tokens: 프로젝트 문서면 토큰 목록(비어 있어도 됨), 프로젝트 밖이면 null
 * @returns {{root: HTMLElement, render: () => void}}
 */
export function createExtractPanel(doc) {
  const root = el("details", {class: "ui-disclosure tk-group ex"});
  const picked = new Map(), renamed = new Map();
  let image = [], frame = 0, busy = false;

  async function call(path, body) {
    const r = await doc.api(path, body === undefined ? {} : {method: "POST", body: JSON.stringify(body)});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `요청 실패(${r.status})`);
    return data;
  }

  function pickImage() {
    const input = el("input", {type: "file", accept: "image/*"});
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
        const canvas = new OffscreenCanvas(
            Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
        const context = canvas.getContext("2d");
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        image = extract.imagePieces(extract.imageColors(context.getImageData(0, 0, canvas.width, canvas.height).data));
        root.open = true;
        render();
        toast(`이미지에서 색 ${image.length}개를 더했어요`);
      } catch (error) {
        toast(`이미지를 읽지 못했어요: ${error.message}`);
      }
    };
    input.click();
  }

  const finalPath = candidate => renamed.get(candidate.path) ?? candidate.path;

  async function applyChosen(candidates) {
    const chosen =
        candidates.filter(c => picked.get(c.path)).map(c => ({...c, path: finalPath(c), name: cssName(finalPath(c))}));
    if (!chosen.length || busy) return;
    busy = true;
    try {
      const {stamp} = await call("/token-table");
      await call(
          "/token-edit",
          {action: "add-many", stamp, tokens: chosen.map(c => ({path: c.path, type: c.type, text: c.value}))});
      const {styles, count} = replaceExtracted(doc.styles(), chosen, modules, {allow: doc.tokens()?.allow ?? []});
      await doc.refresh();
      if (count) doc.apply(styles, "token-extract", count);
      toast(`토큰 ${chosen.length}개를 더하고 값 ${count}곳을 바꿨어요`);
      image = [];
      picked.clear();
      renamed.clear();
    } catch (error) {
      toast(error.message);
    } finally {
      busy = false;
      render();
    }
  }

  function row(candidate) {
    if (!picked.has(candidate.path)) picked.set(candidate.path, candidate.count >= PICK_FROM);
    const check = el("input", {
      type: "checkbox",
      class: "ui-checkbox",
      checked: picked.get(candidate.path) || null,
      "aria-label": `${candidate.path} 고르기`
    });
    check.onchange = () => {
      picked.set(candidate.path, check.checked);
      render();
    };
    const name =
        el("input",
           {class: "ui-input ex-name", value: finalPath(candidate), "aria-label": "토큰 이름", spellcheck: "false"});
    name.onchange = () => {
      const value = name.value.trim();
      if (value && value !== candidate.path)
        renamed.set(candidate.path, value);
      else
        renamed.delete(candidate.path);
    };
    const members = candidate.members.map(m => `${m.value} ×${m.count}`).join("\n");
    return el(
        "li", {class: "hc-row ex-row"}, check,
        candidate.type === "color" ? el("span", {class: "tk-swatch", style: `--tk-color:${candidate.value}`}) : null,
        name,
        el("span", {class: "ex-value", "data-tip": candidate.members.length > 1 ? members : null},
           `${candidate.value} ×${candidate.count}`));
  }

  function draw() {
    frame = 0;
    const tokens = doc.tokens();
    root.hidden = !tokens;
    if (!tokens) return;
    const {candidates, covered} =
        extractFromStyles([doc.styles()], tokens.list, modules, {allow: tokens.allow, extra: image});
    const count = candidates.filter(c => picked.get(c.path) ?? c.count >= PICK_FROM).length;
    root.replaceChildren(
        el("summary", {}, "토큰 뽑기", " ", el("span", {class: "ui-badge"}, String(candidates.length))),
        el("div", {class: "hc-tools"}, el("span", {text: `이미 토큰이 있는 값 ${covered}곳`}),
           el("span", {class: "ex-actions"}, studioIconButton(icon("image"), "이미지에서 색 뽑기", pickImage, quiet),
              studioIconButton(
                  icon("wand"), `고른 ${count}개를 토큰으로 만들고 바꾸기`, () => applyChosen(candidates),
                  {...quiet, disabled: !count || busy}))),
        candidates.length ? el("ul", {class: "hc-list"}, ...candidates.map(row)) :
                            el("p", {class: "tk-empty", text: "토큰으로 뽑을 값이 없어요"}));
  }
  function render() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  return {root, render};
}
