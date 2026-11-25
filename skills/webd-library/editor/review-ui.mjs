import { composer } from "./studio-controls.mjs";
import { iconSvg } from "./icons.mjs";

export function versionLabel(version) {
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})([+-]?)(\d{2})(\d{2})(?:-(\d+))?\.html$/.exec(version);
  return parts ? parts[1] + " " + parts[2] + ":" + parts[3] + ":" + parts[4] + (parts[8] ? " · " + parts[8] : "") : version;
}

// 공유 컨트롤은 패널의 문서에서 생성한다. 여러 편집기를 같은 문서에 마운트할 수 있다.
export function reviewControls(root, prefix = "review-" + crypto.randomUUID() + "-") {
  const doc = root.ownerDocument;
  function node(tag, text = "", cls = "") {
    const el = doc.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function named(el, name) {
    el.id = prefix + name;
    return el;
  }
  function icon(name) {
    const el = node("span", "", "ic");
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = iconSvg(name, 14);
    return el;
  }
  function button(text, action, primary = false) {
    const el = node("button", text, primary ? "ui-control ui-primary" : "ui-control");
    el.type = "button";
    el.onclick = action;
    return el;
  }
  function field(tag, label) {
    const el = node(tag, "", tag === "textarea" ? "ui-input" : tag === "select" ? "ui-select" : "ui-field");
    el.setAttribute("aria-label", label);
    return el;
  }
  function select(label, choices) {
    const el = field("select", label);
    for (const [value, text] of choices) {
      const option = node("option", text);
      option.value = value;
      el.append(option);
    }
    return el;
  }
  let current;
  function modal({ name, title, content, choices, input, composerTarget, onSubmit, wide = false }) {
    if (current) return Promise.resolve(null);
    const dialog = named(node("dialog", "", "ui-dialog review-dialog"), name);
    current = dialog;
    const heading = named(node("h2", title), name + "-title");
    dialog.setAttribute("aria-labelledby", heading.id);
    const form = node("form");
    form.method = "dialog";
    const actions = node("div", "", "review-actions");
    for (const [value, text, primary] of choices) {
      const control = button(text, null, primary);
      control.type = "submit";
      control.value = value;
      if (value === "cancel") {
        control.formNoValidate = true;
        control.autofocus = !input;
      }
      actions.append(control);
    }
    if (input) {
      input.autofocus = true;
      const submit = actions.querySelector('button:not([value="cancel"])');
      const validate = () => { submit.disabled = !input.value.trim(); };
      input.oninput = validate;
      validate();
    }
    if (wide) dialog.classList.add("review-preview");
    form.append(heading);
    if (content) form.append(content);
    if (input && composerTarget) {
      const send = actions.querySelector('button:not([value="cancel"])');
      send.setAttribute("aria-label", send.textContent); send.dataset.tip = send.textContent;
      composerTarget.disabled = true;
      form.append(composer(input,composerTarget,send));
    } else if (input) form.append(input);
    if (onSubmit) {
      const error = node("p", "", "review-send-error");
      error.setAttribute("role", "alert");
      error.hidden = true;
      form.append(error);
      let sending = false;
      dialog.addEventListener("cancel", event => { if (sending) event.preventDefault(); });
      form.onsubmit = async event => {
        if (!sending && event.submitter?.value === "cancel") return;
        event.preventDefault();
        if (sending || !input.value.trim()) return;
        sending = true;
        error.hidden = true;
        input.readOnly = true;
        const controls = Array.from(form.querySelectorAll('button[type="submit"]'));
        controls.forEach(control => control.disabled = true);
        try {
          await onSubmit(input.value.trim());
          dialog.close("request");
        } catch (cause) {
          error.textContent = cause.message;
          error.hidden = false;
          input.focus();
        } finally {
          sending = false;
          input.readOnly = false;
          controls.forEach(control => control.disabled = false);
        }
      };
    }
    form.append(actions);
    dialog.append(form);
    root.append(dialog);
    return new Promise(resolve => {
      dialog.addEventListener("close", () => {
        const choice = dialog.returnValue;
        current = null;
        dialog.remove();
        resolve(choice && choice !== "cancel" ? (input ? input.value.trim() : choice) : null);
      }, { once: true });
      dialog.showModal();
    });
  }
  return { node, named, field, select, button, icon, modal, dismiss() { current?.close("cancel"); } };
}
