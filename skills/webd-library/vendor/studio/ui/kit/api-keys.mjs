// api-keys.mjs — 공용 API 키 목록(keyList)과 그 목록을 띄우는 창(createKeyManager). 셸 화면과 도구 화면이 같이 쓴다.
// 서버 API: GET <base> → { keys:[{provider,name,set,source,hint,env}] } · POST <base>/<제공자> { value } · DELETE <base>/<제공자>
// 키 값은 입력해서 보내기만 하고, 화면에 다시 채우거나 받아 오지 않는다. 저장된 키는 끝 4자리 힌트만 칸에 흐리게 보인다.
import {icon} from "./icons.mjs";

const iconButton = (name, label, cls = "") => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `ui-icon-button ${cls}`.trim();
  b.setAttribute("aria-label", label);
  b.dataset.tip = label;
  b.append(icon(name));
  return b;
};

/**
 * 제공자마다 한 줄(상태 · 이름 · 입력 · 저장 · 지우기). 저장·지우기는 줄마다 바로 서버에 보낸다.
 * 돌려주는 것: { root, refresh(focus?) } — refresh는 목록을 다시 읽고, focus(제공자)를 주면 그 줄 입력란으로 포커스를 옮긴다.
 */
export function keyList({base = "/api/keys"} = {}) {
  const call = async (method, path = "", body) => {
    const res = await fetch(base + path, {
      method,
      headers: {"content-type": "application/json"},
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `실패 (${res.status})`);
    return data;
  };
  const root = document.createElement("div");
  root.className = "ui-key-list";
  const list = document.createElement("ul");
  list.className = "key-list";
  const message = document.createElement("p");
  message.setAttribute("role", "alert");
  message.hidden = true;
  root.append(list, message);
  const alert = (text) => {
    message.textContent = text;
    message.hidden = !text;
  };

  function row(k) {
    const li = document.createElement("li");
    li.className = "key-row";
    const name = document.createElement("label");
    name.className = "key-name";
    name.textContent = k.name;
    const id = `key-${k.provider}`;
    name.htmlFor = id;
    const state = document.createElement("span");
    state.className = "key-state";
    if (k.set) state.append(icon("check"));
    state.dataset.on = String(k.set);
    const input = document.createElement("input");
    Object.assign(input, {id, type: "password", className: "ui-input", autocomplete: "off", spellcheck: false});
    input.setAttribute("autocapitalize", "off");
    if (k.hint) input.placeholder = k.hint;
    const save = iconButton("save", `${k.name} 키 저장`, "ui-primary");
    const remove = iconButton("trash", `${k.name} 키 지우기`);
    remove.hidden = k.source !== "file";
    li.append(state, name, input, save, remove);
    if (k.source?.startsWith("env:")) {
      // 환경변수가 먼저 쓰이므로 여기서 넣어도 소용없다. 이유는 툴팁으로만.
      input.disabled = true;
      save.disabled = true;
      state.replaceChildren(icon("lock"));
      state.dataset.tip = `환경변수 ${k.source.slice(4)}`;
    }
    const busy = (on) => {
      for (const c of [input, save, remove])
        c.disabled = on || (c !== remove && Boolean(k.source?.startsWith("env:")));
    };
    const submit = async () => {
      const value = input.value.trim();
      if (!value) return input.focus();
      busy(true);
      try {
        await call("POST", `/${encodeURIComponent(k.provider)}`, {value});
        input.value = "";
        alert("");
        await refresh(k.provider);
      } catch (e) {
        alert(e.message);
        busy(false);
      }
    };
    save.onclick = submit;
    input.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    };
    remove.onclick = async () => {
      busy(true);
      try {
        await call("DELETE", `/${encodeURIComponent(k.provider)}`);
        alert("");
        await refresh(k.provider);
      } catch (e) {
        alert(e.message);
        busy(false);
      }
    };
    return li;
  }

  async function refresh(focus = null) {
    try {
      const {keys} = await call("GET");
      list.replaceChildren(...keys.map(row));
    } catch (e) {
      alert(e.message);
      return;
    }
    if (focus)
      (list.querySelector(`#key-${CSS.escape(focus)}:not(:disabled)`) || list.querySelector("input:not(:disabled)"))
          ?.focus();
  }
  return {root, refresh};
}

/** 키 목록만 담은 창. 열면 쓸 수 있는 첫 입력란에 포커스가 간다. */
export function createKeyManager({base = "/api/keys"} = {}) {
  let dialog = null;
  return async function openKeyManager() {
    if (dialog) return;
    const opener = document.activeElement;
    const box = document.createElement("dialog");
    dialog = box;
    box.className = "ui-dialog ui-key-manager";
    box.setAttribute("aria-labelledby", "ui-key-title");
    const head = document.createElement("header");
    const title = document.createElement("h2");
    title.id = "ui-key-title";
    title.textContent = "API 키";
    const close = iconButton("clear", "닫기", "ui-icon-quiet ui-icon-compact");
    close.onclick = () => box.close();
    head.append(title, close);
    const keys = keyList({base});
    box.append(head, keys.root);
    box.onclose = () => {
      box.remove();
      dialog = null;
      opener?.focus?.();
    };
    document.body.append(box);
    box.showModal();
    await keys.refresh();
    if (box.open) (keys.root.querySelector("input:not(:disabled)") || close).focus();
  };
}
