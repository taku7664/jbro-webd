import {composer} from "/kit/studio-controls.mjs";
import {openDialog} from "/kit/feedback.mjs";
import {studioElement, studioIconButton} from "/kit/studio-ui.mjs";
import {selectInput} from "/kit/form-fields.mjs";
import {iconSvg} from "/kit/icons.mjs";

import {historyTime} from "./version-time.mjs";

export const versionLabel = version => historyTime(version, true);

// 공유 컨트롤은 패널의 문서에서 생성한다. 여러 편집기를 같은 문서에 마운트할 수 있다.
export function reviewControls(root, prefix = "review-" + crypto.randomUUID() + "-") {
  const doc = root.ownerDocument;
  function node(tag, text = "", cls = "") {
    return studioElement(tag, {ownerDocument: doc, text: text || null, class: cls || null});
  }
  function named(el, name) {
    el.id = prefix + name;
    return el;
  }
  function icon(name) {
    const el = node("span", "", "ic");
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = iconSvg(name);
    return el;
  }
  function button(text, action, primary = false) {
    const el = node("button", text, primary ? "ui-control ui-primary" : "ui-control");
    el.type = "button";
    el.onclick = action;
    return el;
  }
  /** 아이콘만 있는 버튼. 이름은 aria-label과 툴팁으로만 */
  function iconButton(name, label, action, primary = false) {
    return studioIconButton(icon(name), label, action, {class: "ui-icon-compact" + (primary ? " ui-primary" : "")});
  }
  function field(tag, label) {
    const el = node(tag, "", tag === "select" ? "ui-select" : "ui-input");
    el.setAttribute("aria-label", label);
    return el;
  }
  function select(label, choices) {
    return selectInput(choices, choices[0]?.[0], null, {ownerDocument: doc, "aria-label": label});
  }
  let current;
  /** 공용 대화상자(kit feedback.mjs openDialog)로 연다. choices: [[value, 글자, 주요?]] — "cancel"은 물러나는 "닫기" 버튼 */
  function modal({name, title, content, choices, input, composerTarget, onSubmit, wide = false}) {
    if (current) return Promise.resolve(null);
    const actions = choices.map(
        ([value, text, primary]) => value === "cancel" ? {value, label: "닫기", dismiss: true} :
                                                         {value, label: text, primary: Boolean(primary)});
    const body = content ? [content] : [];
    const result = openDialog({
      id: prefix + name,
      title,
      body,
      actions,
      input,
      onSubmit,
      parent: root,
      size: wide ? "lg" : "",
      className: "review-dialog" + (wide ? " review-preview" : ""),
      setup: ({dialog, body: main, buttons}) => {
        current = dialog;
        if (input && composerTarget) {
          // 요청 입력은 대상 칩·보내기 버튼과 한 줄(composer)로 묶는다
          const send = buttons.find((b) => b.value !== "cancel");
          send.setAttribute("aria-label", send.textContent);
          send.dataset.tip = send.textContent;
          composerTarget.disabled = true;
          main.insertBefore(composer(input, composerTarget, send), main.querySelector(".ui-dialog-error"));
        }
      },
    });
    return result.finally(() => { current = null; });
  }
  return {
    node,
    named,
    field,
    select,
    button,
    iconButton,
    icon,
    modal,
    dismiss() {
      current?.close("cancel");
    }
  };
}
