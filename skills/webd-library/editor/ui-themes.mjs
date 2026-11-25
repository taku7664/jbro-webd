export const UI_THEMES = [
  { id: "linen", name: "리넨", scheme: "light" },
  { id: "sage", name: "세이지", scheme: "light" },
  { id: "porcelain", name: "포슬린", scheme: "light" },
  { id: "rose", name: "로즈", scheme: "light" },
  { id: "graphite", name: "그래파이트", scheme: "dark" },
  { id: "midnight", name: "미드나이트", scheme: "dark" },
  { id: "forest", name: "포레스트", scheme: "dark" },
  { id: "plum", name: "플럼", scheme: "dark" },
];

export function isUiTheme(id) {
  return id === "system" || UI_THEMES.some(theme => theme.id === id);
}

// 목록은 이 모듈을 인라인으로 포함해 파일로 열 때도 같은 선택기를 쓴다.
export function createThemePicker({ server }) {
  const root = document.documentElement;
  const key = "library-ui-theme:" + location.pathname;
  let saved = root.dataset.uiTheme || "system";
  let dialog = null;
  let generation = 0;
  function apply(id) {
    root.dataset.uiTheme = isUiTheme(id) ? id : "system";
  }
  if (!server) {
    try { saved = localStorage.getItem(key) || saved; } catch {}
    apply(saved);
  }
  async function refresh() {
    if (dialog) return;
    const version = ++generation;
    try {
      const id = server ? (await (await fetch("/preferences/theme", { cache: "no-store" })).json()).theme
        : localStorage.getItem(key) || "system";
      if (generation === version && !dialog && isUiTheme(id)) apply(saved = id);
    } catch {}
  }
  window.addEventListener("focus", refresh);
  window.addEventListener("pageshow", event => { if (event.persisted) refresh(); });
  return function openThemePicker() {
    if (dialog) return;
    generation++;
    const box = document.createElement("dialog");
    dialog = box;
    box.className = "ui-dialog ui-theme-picker";
    box.setAttribute("aria-labelledby", "ui-theme-title");
    box.innerHTML = '<form><h2 id="ui-theme-title">화면 테마</h2><label class="theme-auto ui-choice"><span>시스템 설정 따르기</span><input type="radio" name="theme" value="system"></label><div class="theme-groups"></div><p role="alert" hidden></p><footer><button type="button" class="ui-control">취소</button><button type="submit" class="ui-control ui-primary">적용</button></footer></form>';
    const form = box.querySelector("form");
    const cancel = form.querySelector('[type="button"]');
    const message = form.querySelector('[role="alert"]');
    for (const [scheme, title] of [["light", "밝은 테마"], ["dark", "어두운 테마"]]) {
      const group = document.createElement("fieldset");
      const legend = document.createElement("legend");
      legend.textContent = title;
      group.append(legend);
      for (const theme of UI_THEMES.filter(theme => theme.scheme === scheme)) {
        const label = document.createElement("label");
        label.className = "theme-choice ui-choice";
        const sample = document.createElement("span");
        sample.className = "theme-sample";
        sample.dataset.uiTheme = theme.id;
        sample.setAttribute("aria-hidden", "true");
        const input = document.createElement("input");
        input.type = "radio"; input.name = "theme"; input.value = theme.id;
        label.append(sample, document.createTextNode(theme.name), input);
        group.append(label);
      }
      form.querySelector(".theme-groups").append(group);
    }
    form.elements.theme.value = isUiTheme(saved) ? saved : "system";
    form.onchange = () => { message.hidden = true; apply(form.elements.theme.value); };
    cancel.onclick = () => box.close();
    let pending = false;
    box.oncancel = event => { if (pending) event.preventDefault(); };
    form.onsubmit = async event => {
      event.preventDefault();
      if (pending) return;
      const theme = form.elements.theme.value;
      pending = true;
      const controls = [...form.querySelectorAll("button, input")];
      controls.forEach(control => { control.disabled = true; });
      try {
        if (server) {
          const res = await fetch("/preferences/theme", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ theme }) });
          if (!res.ok) throw Error();
        } else localStorage.setItem(key, theme);
        saved = theme;
        box.close();
      } catch {
        message.textContent = "테마를 저장하지 못했습니다. 다시 시도해 주세요.";
        message.hidden = false;
      } finally {
        pending = false;
        controls.forEach(control => { control.disabled = false; });
      }
    };
    box.onclose = () => {
      apply(saved);
      box.remove(); dialog = null;
      [...document.querySelectorAll("#menubar .mb-top")].find(button => button.textContent === "보기")?.focus();
    };
    document.body.append(box);
    box.showModal();
    form.querySelector(":checked").focus();
  };
}
