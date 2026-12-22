export const UI_THEMES = [
  {id: "linen", name: "리넨", scheme: "light"},
  {id: "sage", name: "세이지", scheme: "light"},
  {id: "porcelain", name: "포슬린", scheme: "light"},
  {id: "rose", name: "로즈", scheme: "light"},
  {id: "orbit", name: "오비트", scheme: "dark"},
  {id: "graphite", name: "그래파이트", scheme: "dark"},
  {id: "midnight", name: "미드나이트", scheme: "dark"},
  {id: "forest", name: "포레스트", scheme: "dark"},
  {id: "plum", name: "플럼", scheme: "dark"},
];

export function isUiTheme(id) {
  return id === "system" || UI_THEMES.some(theme => theme.id === id);
}

/**
 * 테마 견본 목록(시스템 설정 따르기 + 밝은·어두운 테마). 라디오 이름은 "theme"이다.
 * 창(createThemePicker)과 설정 창이 같이 쓴다. 저장은 부르는 쪽이 한다.
 */
export function themeChoices({value = "orbit", onChange = null} = {}) {
  const root = document.createElement("div");
  root.className = "ui-theme-choices";
  root.innerHTML =
      "<label class=\"theme-auto ui-choice\"><span>시스템 설정 따르기</span><input type=\"radio\" name=\"theme\" value=\"system\"></label>";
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
      input.type = "radio";
      input.name = "theme";
      input.value = theme.id;
      label.append(sample, document.createTextNode(theme.name), input);
      group.append(label);
    }
    root.append(group);
  }
  const checked = isUiTheme(value) ? value : "orbit";
  for (const input of root.querySelectorAll("input"))
    input.checked = input.value === checked;
  if (onChange) root.addEventListener("change", event => onChange(event.target.value));
  return root;
}

// 목록은 이 모듈을 인라인으로 포함해 파일로 열 때도 같은 선택기를 쓴다.
export function createThemePicker({server}) {
  const root = document.documentElement;
  const key = "library-ui-theme:" + location.pathname;
  let saved = root.dataset.uiTheme || "orbit";
  let dialog = null;
  let generation = 0;
  function apply(id) {
    root.dataset.uiTheme = isUiTheme(id) ? id : "orbit";
  }
  // JBro Studio 셸 안(iframe)이면 셸이 테마를 바꿨다는 신호를 받아 바로 칠한다. 저장된 값은 서버(셸 설정) 하나뿐이다.
  // 처음 불릴 때 셸에 "화면 준비됨"을 알린다. 셸은 이 신호(또는 load)를 받으면 탭의 로딩 표시를 걷는다.
  const framed = window.parent !== window;
  if (framed) window.parent.postMessage({type: "jbro-studio:ready"}, "*");
  if (framed)
    window.addEventListener("message", event => {
      if (event.source !== window.parent || event.data?.type !== "jbro-studio:theme" || !isUiTheme(event.data.theme))
        return;
      saved = event.data.theme;
      if (!dialog) apply(saved);
    });
  if (!server) {
    try {
      saved = localStorage.getItem(key) || saved;
    } catch {}
    apply(saved);
  }
  async function refresh() {
    if (dialog) return;
    const version = ++generation;
    try {
      const id = server ? (await (await fetch("/preferences/theme", {cache: "no-store"})).json()).theme :
                          localStorage.getItem(key) || "orbit";
      if (generation === version && !dialog && isUiTheme(id)) apply(saved = id);
    } catch {}
  }
  window.addEventListener("focus", refresh);
  window.addEventListener("pageshow", event => {
    if (event.persisted) refresh();
  });
  return function openThemePicker() {
    if (dialog) return;
    generation++;
    const opener = document.activeElement;
    const box = document.createElement("dialog");
    dialog = box;
    box.className = "ui-dialog ui-theme-picker";
    box.setAttribute("aria-labelledby", "ui-theme-title");
    box.innerHTML =
        "<form><h2 id=\"ui-theme-title\">화면 테마</h2><p role=\"alert\" hidden></p><footer><button type=\"button\" class=\"ui-control\">닫기</button><button type=\"submit\" class=\"ui-control ui-primary\">적용</button></footer></form>";
    const form = box.querySelector("form");
    const cancel = form.querySelector("[type=\"button\"]");
    const message = form.querySelector("[role=\"alert\"]");
    form.querySelector("h2").after(themeChoices({value: saved}));
    form.onchange = () => {
      message.hidden = true;
      apply(form.elements.theme.value);
    };
    cancel.onclick = () => box.close();
    let pending = false;
    box.oncancel = event => {
      if (pending) event.preventDefault();
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (pending) return;
      const theme = form.elements.theme.value;
      pending = true;
      const controls = [...form.querySelectorAll("button, input")];
      controls.forEach(control => { control.disabled = true; });
      try {
        if (server) {
          const res = await fetch(
              "/preferences/theme",
              {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({theme})});
          if (!res.ok) throw Error();
        } else
          localStorage.setItem(key, theme);
        saved = theme;
        // 셸(부모)에 바뀌었다고만 알린다. 셸은 자기 설정을 다시 읽는다(값을 믿지 않는다).
        if (framed && server) window.parent.postMessage({type: "jbro-studio:theme-changed"}, "*");
        box.close();
      } catch {
        message.textContent = "테마를 저장하지 못했어요. 다시 시도해 주세요.";
        message.hidden = false;
      } finally {
        pending = false;
        controls.forEach(control => { control.disabled = false; });
      }
    };
    box.onclose = () => {
      apply(saved);
      box.remove();
      dialog = null;
      ([...document.querySelectorAll("#menubar .mb-top")].find(button => button.textContent === "보기") || opener)
          ?.focus?.();
    };
    document.body.append(box);
    box.showModal();
    form.querySelector(":checked").focus();
  };
}
