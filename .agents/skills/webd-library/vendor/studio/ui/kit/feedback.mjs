// feedback.mjs — 공용 대화상자(openDialog·confirmDialog·alertDialog), 토스트(toast), 글 복사(copyText·writeClipboard). 규칙은 DESIGN.md 5절.
// 브라우저 confirm()·alert()·prompt()와 도구 전용 모달 대신 이것을 쓴다.

let dialogSeq = 0;
const make = (tag, className, text, doc = document) => {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

/**
 * 대화상자를 열고, 고른 버튼의 value를 돌려준다. 물러나면(닫기·Esc) null.
 *   title    제목(필수)
 *   body     본문: 문자열(문단 하나) · 노드 · 그 배열
 *   actions  버튼 [{ value, label, primary?, danger?, dismiss? }] — 왼쪽부터 놓인다. 물러나는 버튼(dismiss)은 맨 왼쪽 "닫기"
 *   size     "sm"(400px) · ""(560px) · "lg"(880px) · "xl"(화면 가득)
 *   input    입력란 노드. 주면 비어 있을 때 확정 버튼이 꺼지고, 결과로 입력값(앞뒤 공백 제거)을 돌려준다
 *   onSubmit async (입력값) => {} — 주면 끝날 때까지 창을 열어 두고, 실패하면 오류 문구를 창 안에 보인다
 *   id       대화상자 id(제목 id는 `${id}-title`)
 *   className 대화상자에 더할 클래스(도구 전용 배치용)
 *   parent   대화상자를 붙일 곳(기본 document.body)
 *   setup    ({ dialog, form, body, buttons }) => {} — 열기 직전에 한 번 부른다(버튼 옮기기 같은 도구 전용 손질)
 */
export function openDialog({
  title,
  body = null,
  actions = [{value: "close", label: "닫기", dismiss: true}],
  size = "",
  input = null,
  onSubmit = null,
  id = null,
  className = "",
  parent = null,
  setup = null
} = {}) {
  const host = parent || document.body;
  const doc = host.ownerDocument;
  const mk = (tag, cls, text) => make(tag, cls, text, doc);
  const returnTo = doc.activeElement;
  const dialog = mk("dialog", ["ui-dialog", size && `ui-dialog-${size}`, className].filter(Boolean).join(" "));
  dialog.id = id || `ui-dialog-${++dialogSeq}`;
  const form = mk("form");
  form.method = "dialog";
  const head = mk("div", "ui-dialog-head");
  const heading = mk("h2", null, title);
  heading.id = `${dialog.id}-title`;
  dialog.setAttribute("aria-labelledby", heading.id);
  head.append(heading);
  const main = mk("div", "ui-dialog-body");
  for (const part of [].concat(body ?? []))
    main.append(typeof part === "string" ? mk("p", null, part) : part);
  if (input && !main.contains(input)) main.append(input);
  const error = mk("p", "ui-dialog-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  main.append(error);
  const foot = mk("div", "ui-dialog-foot");
  const dismissValues = new Set(actions.filter((a) => a.dismiss).map((a) => a.value));
  const buttons = actions.map((a) => {
    const b = mk("button", (a.primary ? "ui-primary" : "ui-control") + (a.danger ? " ui-danger" : ""), a.label);
    b.type = "submit";
    b.value = a.value;
    if (a.dismiss) b.formNoValidate = true;
    return b;
  });
  foot.append(...buttons);
  const confirmButton = buttons.find((b) => !dismissValues.has(b.value));
  // 기본 포커스: 입력란 > (위험 동작이 있으면) 물러나기 > 주요 버튼 > 첫 버튼
  const focus = input || (actions.some((a) => a.danger) ? buttons.find((b) => dismissValues.has(b.value)) : null) ||
      buttons[actions.findIndex((a) => a.primary)] || buttons[0];
  if (focus) focus.autofocus = true;
  if (input) {
    const validate = () => {
      if (confirmButton) confirmButton.disabled = !input.value.trim();
    };
    input.addEventListener("input", validate);
    validate();
    // 브라우저는 Enter를 첫 제출 버튼(맨 왼쪽 "닫기")으로 보낸다. 한 줄 입력의 Enter는 확정 버튼으로 보낸다.
    if (input.localName === "input")
      input.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" || e.isComposing || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        if (confirmButton && !confirmButton.disabled) form.requestSubmit(confirmButton);
      });
  }
  if (onSubmit) {
    let sending = false;
    dialog.addEventListener("cancel", (e) => {
      if (sending) e.preventDefault();
    });
    form.addEventListener("submit", async (e) => {
      if (!sending && dismissValues.has(e.submitter?.value)) return;
      e.preventDefault();
      if (sending || (input && !input.value.trim())) return;
      sending = true;
      error.hidden = true;
      if (input) input.readOnly = true;
      for (const b of buttons)
        b.disabled = true;
      try {
        await onSubmit(input ? input.value.trim() : e.submitter?.value);
        dialog.close(e.submitter?.value || confirmButton?.value || "");
      } catch (cause) {
        error.textContent = cause?.message || String(cause);
        error.hidden = false;
        (input || confirmButton)?.focus();
      } finally {
        sending = false;
        if (input) input.readOnly = false;
        for (const b of buttons)
          b.disabled = false;
        if (input) input.dispatchEvent(new Event("input"));
      }
    });
  }
  form.append(head, main, foot);
  dialog.append(form);
  host.append(dialog);
  if (setup) setup({dialog, form, body: main, buttons});
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      const value = dialog.returnValue;
      dialog.remove();
      if (returnTo && returnTo.isConnected && typeof returnTo.focus === "function") returnTo.focus();
      resolve(value && !dismissValues.has(value) ? (input ? input.value.trim() : value) : null);
    }, {once: true});
    dialog.showModal();
  });
}

/** 묻고 확인받기. 확정하면 true. 위험 동작이면 danger: true(기본 포커스가 "닫기"로 간다). */
export async function confirmDialog({title, message = null, confirm, danger = false, id = null}) {
  const value = await openDialog({
    title,
    body: message,
    size: "sm",
    id,
    actions: [
      {value: "close", label: "닫기", dismiss: true},
      {value: "confirm", label: confirm, primary: true, danger},
    ]
  });
  return value === "confirm";
}

/** 알리기만 하는 창. */
export async function alertDialog({title, message = null, id = null}) {
  await openDialog(
      {title, body: message, size: "sm", id, actions: [{value: "ok", label: "확인", primary: true, dismiss: true}]});
}

let toastNode = null;
let toastTimer = 0;
/**
 * 화면 아래 가운데에 한 문장을 잠깐 보인다. 하나만 있고, 새로 부르면 바꿔 쓴다.
 * action: { label, run } — 버튼 하나(예: 되돌리기). 있으면 5초, 없으면 3초(Toss).
 */
export function toast(message, {action = null} = {}) {
  if (!toastNode || !toastNode.isConnected) {
    toastNode = make("div", "ui-toast");
    toastNode.setAttribute("role", "status");
    toastNode.setAttribute("aria-live", "polite");
    document.body.append(toastNode);
  }
  clearTimeout(toastTimer);
  const text = make("span", null, message);
  toastNode.replaceChildren(text);
  if (action) {
    const b = make("button", "ui-control", action.label);
    b.type = "button";
    b.addEventListener("click", () => {
      hideToast();
      action.run();
    });
    toastNode.append(b);
  }
  toastNode.hidden = false;
  toastTimer = setTimeout(hideToast, action ? 5000 : 3000);
  return toastNode;
}
export function hideToast() {
  clearTimeout(toastTimer);
  if (toastNode) toastNode.hidden = true;
}

/**
 * 글을 클립보드에 쓴다. 성공하면 true, 못 쓰면 false.
 * text가 Promise(받아 오는 중인 글)면 ClipboardItem으로 넘겨 클릭으로 얻은 복사 권한이 이어지게 한다.
 * 그 Promise가 실패하면 그 오류를 그대로 던진다(호출한 쪽이 "받아 오지 못했어요"를 알린다).
 * 순서: ClipboardItem(Promise일 때) → navigator.clipboard.writeText → 숨은 textarea + execCommand("copy")
 */
export async function writeClipboard(text) {
  if (typeof text !== "string") {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      try {
        await navigator.clipboard.write([new ClipboardItem(
            {"text/plain": Promise.resolve(text).then((t) => new Blob([t], {type: "text/plain"}))})]);
        return true;
      } catch {}
    }
    text = String(await text);
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const area = document.createElement("textarea");
  area.value = text;
  area.readOnly = true;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = Boolean(document.execCommand && document.execCommand("copy"));
  } catch {}
  area.remove();
  return ok;
}

/**
 * 글을 복사하고 결과를 알린다. 성공하면 true.
 *   done        성공 문구(토스트)
 *   notify      성공 문구를 보일 함수(기본 toast)
 *   failTitle   실패 알림 제목 · failMessage 실패 알림 본문(alertDialog)
 *   onFail      주면 실패 알림 대신 이것을 부른다
 */
export async function copyText(
    text, done,
    {notify = toast, failTitle = "복사하지 못했어요", failMessage = "직접 골라 복사해 주세요.", onFail = null} = {}) {
  if (await writeClipboard(text)) {
    if (done) notify(done);
    return true;
  }
  if (onFail)
    onFail();
  else
    alertDialog({title: failTitle, message: failMessage});
  return false;
}
