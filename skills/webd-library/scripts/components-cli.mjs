// components-cli.mjs — 프로젝트 컴포넌트(마스터·인스턴스) 명령. 편집기와 같은 계산(ui/components.mjs)을 쓴다.
//   components list  <라이브러리>                    마스터(이름·문서·변형 축·슬롯)와 쓰는 곳
//   components check <라이브러리>                    마스터가 없는 인스턴스, 이름이 겹친 마스터, 마스터와 달라진 인스턴스.
//                                                  하나라도 있으면 종료 코드 2
//   components sync  <라이브러리|문서> [--dry-run]   인스턴스를 마스터에 맞추고 문서의 컴포넌트 블록(마스터 CSS)을 다시 쓴다.
//                                                  이전 내용은 버전으로 남는다
//   components matrix <라이브러리> <이름> [--out 파일.html]  변형 × 상태 매트릭스 HTML(편집기 매트릭스와 같은 계산)
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, relative, resolve} from "node:path";
import {documentPaths} from "../features/document/document-list.mjs";
import {save} from "../features/document/document-store.mjs";
import {loadComponents} from "../features/components/project-components.mjs";
import {projectRoot} from "../features/tokens/project-tokens.mjs";
import {stripTokenBlock, withTokenBlock} from "../features/tokens/token-block.mjs";
import {componentCss, stripComponentBlock, syncInstances, withComponentBlock} from "../ui/components.mjs";
import {matrixHtml} from "../ui/component-matrix.mjs";
import {loadProjectTokens} from "../features/tokens/project-tokens.mjs";
import {layerCss} from "../features/tokens/token-block.mjs";
import {out, usage} from "./cli-common.mjs";
import {withDocument} from "./document-cli.mjs";

const USAGE =
    "components list|check <라이브러리> | sync <라이브러리|문서> [--dry-run] | matrix <라이브러리> <이름> [--out 파일.html]";
const FAILED = 2;
const fail = (message, code) => Object.assign(new Error(message), {code});

/** @param {object} o @returns {Promise<number>} 종료 코드 */
export async function runComponents(o) {
  const [action, target, ...extra] = o._;
  if (!["list", "check", "sync", "matrix"].includes(action) || !target ||
      extra.length > (action === "matrix" ? 1 : 0) || (action === "matrix" && !extra.length))
    throw usage(USAGE);
  const root = await projectRoot(resolve(target));
  if (!root) throw fail(`라이브러리 밖입니다: ${target}`, 3);
  const library = await loadComponents(root);
  if (action === "list") return runList(o, root, library);
  if (action === "check") return runCheck(o, root, library);
  if (action === "matrix") return runMatrix(o, root, library, extra[0]);
  return runSync(o, root, library, /\.jwebd$/i.test(target) ? [resolve(target)] : documentPaths(root));
}

function runList(o, root, {masters, usage, duplicates, broken}) {
  const list = [...masters.values()].map(
      master => ({
        name: master.name,
        path: relative(root, master.path),
        variants: master.variants,
        slots: master.slots,
        dropped: master.dropped,
        usage: (usage.get(master.name) ?? []).map(({path, count}) => ({path: relative(root, path), count}))
      }));
  out(o, {root, masters: list, duplicates, broken}, () => {
    for (const m of list) {
      const axes = m.variants.map(v => `${v.axis}=${v.values.join("|")}`).join(" ");
      const count = m.usage.reduce((sum, u) => sum + u.count, 0);
      console.log(`${m.name}  ${m.path}${axes ? "  " + axes : ""}${
          m.slots.length ? "  슬롯 " + m.slots.join(",") : ""}  쓰는 곳 ${count}`);
    }
    if (!list.length) console.log("마스터가 없습니다. 문서 본문 첫 요소에 data-webd-master=\"이름\"을 다세요.");
  });
  return 0;
}

function runCheck(o, root, {masters, duplicates, docs, broken}) {
  const issues = [];
  for (const {name, paths} of duplicates)
    issues.push({kind: "duplicate", name, paths: paths.map(path => relative(root, path))});
  for (const {path, html} of docs) {
    const {updated, missing} = syncInstances(html, masters);
    for (const name of missing)
      issues.push({kind: "missing", name, path: relative(root, path)});
    for (const name of updated)
      issues.push({kind: "outdated", name, path: relative(root, path)});
  }
  const KIND = {
    duplicate: "이름이 겹친 마스터",
    missing: "마스터가 없는 인스턴스",
    outdated: "마스터와 달라진 인스턴스"
  };
  out(o, {root, issues, broken}, () => {
    for (const i of issues)
      console.log(`${KIND[i.kind]}  ${i.name}  ${i.path ?? i.paths.join(", ")}`);
    if (!issues.length) console.log("문제 없음");
  });
  return issues.length ? FAILED : 0;
}

/** 문서 하나를 새 내용으로 저장한다(이전 내용은 버전으로 남는다). */
export function saveDocument(session, html) {
  const dir = mkdtempSync(join(tmpdir(), "webd-components-"));
  try {
    writeFileSync(join(dir, "component.html"), html);
    save(session.lib, {id: session.id, file: join(dir, "component.html")});
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

async function runSync(o, root, {masters}, paths) {
  const documents = [];
  for (const path of paths) {
    const report = await withDocument({_: [path]}, {save: !o.dryRun}, async (_, session) => {
      const raw = readFileSync(session.file, "utf8");
      const {html: tokenless, css: tokens} = stripTokenBlock(raw);
      const body = stripComponentBlock(tokenless).html;
      const {html, updated, missing} = syncInstances(body, masters);
      const next = withTokenBlock(withComponentBlock(html, componentCss(html, masters)), tokens);
      if (next !== raw && !o.dryRun) saveDocument(session, next);
      return {path: relative(root, path), changed: next !== raw, updated, missing};
    });
    documents.push(report);
  }
  const changed = documents.filter(d => d.changed);
  out(o, {root, dryRun: Boolean(o.dryRun), documents}, () => {
    for (const d of changed)
      console.log(`${o.dryRun ? "바뀔" : "바꾼"} 문서  ${d.path}${
          d.updated.length ? "  인스턴스 " + d.updated.join(",") : ""}`);
    for (const d of documents.filter(d => d.missing.length))
      console.log(`마스터 없음  ${d.path}  ${d.missing.join(",")}`);
    console.log(
        `문서 ${changed.length}개 ${o.dryRun ? "바뀔" : "바꿈"}, 그대로 ${documents.length - changed.length}개`);
  });
  return 0;
}

async function runMatrix(o, root, {masters}, name) {
  const master = masters.get(name);
  if (!master) throw fail(`없는 컴포넌트입니다: ${name}`, 3);
  const {css} = await loadProjectTokens(root);
  const result = matrixHtml(master, masters, {tokens: css ? layerCss(css) : ""});
  if (o.out) {
    if (!/\.html?$/i.test(o.out)) throw usage("--out은 HTML 파일이어야 합니다.");
    writeFileSync(resolve(o.out), result.html);
  }
  const report = {
    name,
    combos: result.combos,
    states: result.states,
    cut: result.cut,
    ...(o.out ? {path: resolve(o.out)} : {html: result.html})
  };
  out(o, report, () => {
    if (!o.out) return console.log(result.html);
    console.log(`${resolve(o.out)}  변형 ${result.combos}개 × 상태 ${result.states.length}개${
        result.cut ? " (조합이 많아 일부만)" : ""}`);
  });
  return 0;
}
