// home.mjs — WebD 스튜디오 홈: 왼쪽 가상 폴더 트리 · 오른쪽 카드 보기. 서버 API(/api/…)만 부른다.
// 문서 파일은 라이브러리에 그대로 두고 폴더 소속만 바꾼다. 문서를 누르면 그 문서의 편집기를 새 탭으로 연다.
import {createThemePicker} from "/kit/ui-themes.mjs";
import {icon} from "/kit/icons.mjs";
import {initTooltips} from "/kit/tooltip.mjs";
import {bindContextMenu} from "/kit/context-menu.mjs";
import {confirmDialog, openDialog, toast} from "/kit/feedback.mjs";
import {createMenubar} from "/kit/menubar.mjs";
import {studioElement as el, studioIconButton} from "/kit/studio-ui.mjs";
import {bindTree, treeNode} from "/kit/tree.mjs";
import {bindFileDrag} from "/kit/file-drag.mjs";
import {createFolderView} from "/assets/folder-view.mjs";

const $ = id => document.getElementById(id);
let data = {name: "WebD 라이브러리", folders: [], docs: []};
let current = "";  // 보고 있는 가상 경로("" = 맨 위, "/폴더/하위")
const expanded = new Set();
const openThemePicker = createThemePicker({server: true});

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    cache: "no-store",
    headers: body ? {"content-type": "application/json"} : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error || `요청이 실패했어요 (${res.status})`), {status: res.status});
  return out;
}

// ---------- 가상 경로 ----------
const folderOfKey = key => key.slice(1);
const keyOf = folder => folder ? "/" + folder : "";
const lastName = folder => folder.slice(folder.lastIndexOf("/") + 1);
const parentFolder = folder => folder.includes("/") ? folder.slice(0, folder.lastIndexOf("/")) : "";
const docKey = doc => keyOf(doc.folder) + "/" + encodeURIComponent(doc.rel);
const docAt = path => data.docs.find(doc => docKey(doc) === path) ?? null;
const join = (folder, name) => folder ? folder + "/" + name : name;

async function list(key) {
  const folder = folderOfKey(key);
  if (folder && !data.folders.includes(folder)) throw Object.assign(new Error("없는 폴더예요"), {status: 404});
  const folders = data.folders.filter(path => parentFolder(path) === folder)
                      .map(path => ({kind: "folder", name: lastName(path), path: keyOf(path)}));
  const docs = data.docs.filter(doc => doc.folder === folder)
                   .sort((a, b) => a.name.localeCompare(b.name, "ko"))
                   .map(doc => ({kind: "file", name: doc.name, path: docKey(doc)}));
  return {entries: [...folders, ...docs]};
}

async function thumb(path) {
  const doc = docAt(path);
  return doc ? `/api/thumb?rel=${encodeURIComponent(doc.rel)}&v=${encodeURIComponent(doc.updatedAt ?? "")}` : null;
}

// ---------- 명령 ----------
async function reload() {
  data = await api("GET", "/api/library");
  if (data.broken?.length) toast(`읽지 못한 문서 ${data.broken.length}개: ${data.broken[0].rel}`);
  drawTree();
  await view.refresh();
}

async function run(task) {
  try {
    await task();
  } catch (error) {
    toast(error.message);
  }
  await reload().catch(error => toast(error.message));
}

function ask({title, label, value = "", confirm, submit}) {
  const input = el("input", {className: "ui-input", value, autocomplete: "off"});
  return openDialog({
    title,
    body: el("label", {className: "ui-label"}, label, input),
    input,
    actions: [{value: "close", label: "닫기", dismiss: true}, {value: "ok", label: confirm, primary: true}],
    onSubmit: async typed => {
      await submit(typed.trim());
      await reload();
    }
  });
}

function openDoc(doc) {
  // 팝업 차단을 피하려고 누른 순간에 창을 먼저 연다
  const win = window.open("", "webd-" + doc.rel);
  api("POST", "/api/docs/open", {rel: doc.rel})
      .then(({url}) => {
        if (win) win.location.href = url;
        else location.href = url;
      })
      .catch(error => {
        win?.close();
        toast(error.message);
      });
}

const newDoc = (key = current) => ask({
  title: "새 문서",
  label: "이름",
  value: "새 문서",
  confirm: "만들기",
  submit: async name => {
    const {rel} = await api("POST", "/api/docs/new", {name, folder: folderOfKey(key)});
    await reload();
    const doc = data.docs.find(d => d.rel === rel);
    if (doc) openDoc(doc);
  }
});
const newFolder = (key = current) => ask({
  title: "새 폴더",
  label: "이름",
  confirm: "만들기",
  submit: name => api("POST", "/api/folders/add", {path: join(folderOfKey(key), name)})
});
const renameDoc = doc => ask({
  title: "이름 바꾸기",
  label: "문서 이름",
  value: doc.name,
  confirm: "바꾸기",
  submit: name => api("POST", "/api/docs/rename", {rel: doc.rel, name})
});
const renameFolder = folder => ask({
  title: "폴더 이름 바꾸기",
  label: "폴더 이름",
  value: lastName(folder),
  confirm: "바꾸기",
  submit: async name => {
    await api("POST", "/api/folders/rename", {from: folder, to: join(parentFolder(folder), name)});
    if (current === keyOf(folder)) current = keyOf(join(parentFolder(folder), name));
  }
});
async function removeFolder(folder) {
  if (!await confirmDialog({
        title: "폴더 지우기",
        message: `“${lastName(folder)}” 폴더를 지울까요? 안의 문서는 상위 폴더로 옮겨져요.`,
        confirm: "지우기",
        danger: true
      }))
    return;
  await run(() => api("POST", "/api/folders/remove", {path: folder}));
}
async function trashDoc(doc) {
  if (!await confirmDialog({
        title: "휴지통으로",
        message: `“${doc.name}”을 라이브러리 휴지통(.trash)으로 옮길까요?`,
        confirm: "옮기기",
        danger: true
      }))
    return;
  await run(() => api("POST", "/api/docs/remove", {rels: [doc.rel]}));
}

/** 문서·폴더를 가상 폴더로 옮긴다 */
function move(path, key) {
  const doc = docAt(path), target = folderOfKey(key);
  if (doc) return run(() => api("POST", "/api/docs/move", {rels: [doc.rel], folder: target}));
  const folder = folderOfKey(path);
  return run(() => api("POST", "/api/folders/rename", {from: folder, to: join(target, lastName(folder))}));
}

// ---------- 화면 ----------
const view = createFolderView({
  list,
  thumb,
  project: () => ({root: "", name: data.name}),
  open: path => {
    const doc = docAt(path);
    if (doc) openDoc(doc);
  },
  newFolder,
  move,
  canMove: () => true,
  shown: key => {
    current = key;
    for (let folder = folderOfKey(key); folder; folder = parentFolder(folder))
      expanded.add(folder);
    drawTree();
  },
  failed: error => toast(`폴더를 읽지 못했어요. ${error.message}`)
});
view.root.querySelector(".folder-bar")
    .append(studioIconButton(icon("file-plus"), "새 문서", () => newDoc(), {class: "ui-icon-quiet"}));
$("panel").append(view.root);

const tree = el("div", {"aria-label": "폴더"});
bindTree(tree);
$("side-tree").append(tree);
$("side-tools").append(studioIconButton(icon("folder-plus"), "새 폴더", () => newFolder(), {class: "ui-icon-quiet"}));

function drawTree() {
  const node = (folder, label, glyph) => {
    const children = data.folders.filter(path => parentFolder(path) === folder && path !== folder);
    const open = !folder || expanded.has(folder);
    const n = treeNode({
      label,
      glyph,
      selected: keyOf(folder) === current,
      expanded: children.length ? (folder ? open : true) : null,
      onToggle: () => {
        if (expanded.has(folder)) expanded.delete(folder);
        else expanded.add(folder);
        drawTree();
      },
      onPick: () => void view.show(keyOf(folder))
    });
    n.item.dataset.path = keyOf(folder);
    if (children.length) n.attach(children.map(path => node(path, lastName(path), icon("folder")).item));
    if (children.length && !open) n.setExpanded(false);
    return n;
  };
  tree.replaceChildren(node("", data.name, icon("library")).item);
}

bindFileDrag(tree, {
  pathAt: () => null,
  folderAt: node => {
    const item = node.closest(".tree-item");
    return item ? {dir: item.dataset.path, node: item.querySelector(":scope > .tree-row")} : null;
  },
  move
});

const docItems = doc => [
  {label: "열기", icon: "folder-open", run: () => openDoc(doc)},
  {label: "이름 바꾸기", icon: "edit", key: "F2", run: () => renameDoc(doc)},
  {label: "복제", icon: "copy", run: () => run(() => api("POST", "/api/docs/duplicate", {rel: doc.rel}))},
  null,
  {label: "휴지통으로", icon: "trash", danger: true, run: () => trashDoc(doc)}
];
const folderItems = key => {
  const folder = folderOfKey(key);
  return [
    {label: "새 문서", icon: "file-plus", run: () => newDoc(key)},
    {label: "새 폴더", icon: "folder-plus", run: () => newFolder(key)},
    ...(folder ? [null, {label: "이름 바꾸기", icon: "edit", run: () => renameFolder(folder)},
                  {label: "폴더 지우기", icon: "trash", danger: true, run: () => removeFolder(folder)}] :
                 [])
  ];
};
bindContextMenu(view.root, ".ui-tile", tile => {
  const doc = docAt(tile.dataset.path);
  return doc ? docItems(doc) : folderItems(tile.dataset.path);
});
bindContextMenu(tree, ".tree-item", item => folderItems(item.dataset.path));
view.grid.addEventListener("keydown", event => {
  const doc = docAt(event.target.closest?.(".ui-tile")?.dataset.path ?? "");
  if (!doc) return;
  if (event.key === "F2") renameDoc(doc);
  else if (event.key === "Delete") void trashDoc(doc);
  else return;
  event.preventDefault();
});

createMenubar($("menubar"), [
  {
    label: "파일",
    items: () => [
      {label: "새 문서", icon: "file-plus", run: () => newDoc()},
      {label: "새 폴더", icon: "folder-plus", run: () => newFolder()},
    ]
  },
  {
    label: "보기",
    items: () => [
      {label: "새로 고침", icon: "reset", run: () => reload().catch(error => toast(error.message))},
      {label: "화면 테마", icon: "theme", run: openThemePicker}
    ]
  }
],
              {icon: name => icon(name)});
window.addEventListener("focus", () => reload().catch(() => {}));
initTooltips();
await reload().catch(error => toast(error.message));
await view.show("");
