// token-picker.mjs — 스타일 탭 값 칸 옆 토큰 버튼. 속성에 맞는 타입의 라이브러리 토큰만 후보로 보이고,
// 고르면 커서가 있는 값 하나만 var(--이름)으로 바꾼다. 속성별 타입은 공용 tools/tokens/scope.mjs를 쓴다.
import {icon} from "/kit/icons.mjs";
import {openMenu, studioElement as el, studioIconButton} from "/kit/studio-ui.mjs";
import {fitsProperty, segmentAt, tokenTypesFor} from "/tools/tokens/scope.mjs";

/**
 * 속성에 맞는 토큰 메뉴를 연다. 고르면 pick(var(--이름))을 부른다.
 * @param {{property: string, anchor: HTMLElement, tokens: () => object[]|null, pick: (text: string) => void}} options
 * @returns {boolean} 후보가 있어 메뉴를 열었는지
 */
export function openTokenMenu({property, anchor, tokens, pick}) {
  const list = tokenCandidates(property, tokens);
  if (!list.length) return false;
  const items = [];
  let aliasDone = false;
  for (const token of list) {
    if (!token.alias && !aliasDone && items.length) items.push(null);
    if (!token.alias) aliasDone = true;
    items.push({
      label: token.name,
      icon: token.type === "color" ? token.css : null,
      tip: token.problem ?? token.css ?? "",
      disabled: Boolean(token.problem),
      run: () => pick(`var(${token.name})`)
    });
  }
  openMenu(items, {anchor}, {
    label: "토큰",
    className: "token-menu",
    icon: color => color ? el("span", {class: "token-menu-swatch", style: `--tk-color:${color}`}) : null,
  });
  return true;
}

/** 속성 용도에 맞는 타입의 토큰. 맞는 이름(간격 → space·gap 등)을 앞에, 같은 무리 안에서는 원래 순서(의미 토큰 먼저) */
export function tokenCandidates(property, tokens) {
  const types = tokenTypesFor(property);
  const fits = token => Number(fitsProperty(property, token.type, token.name));
  return (tokens() ?? []).filter(token => types.includes(token.type)).sort((a, b) => fits(b) - fits(a));
}

/**
 * @param {{name: HTMLInputElement, value: HTMLInputElement, tokens: () => object[]|null, pick: (text: string) => void}} row
 *   tokens: 라이브러리 토큰 후보(없으면 null), pick: 바꾼 값 글을 넘겨 줄 편집에 반영
 * @returns {HTMLButtonElement}
 */
export function tokenPickerButton({name, value, tokens, pick}) {
  let caret = 0;
  const remember = () => { caret = value.selectionStart ?? value.value.length; };
  value.addEventListener("keyup", remember);
  value.addEventListener("pointerup", remember);
  value.addEventListener("blur", remember);
  const button = studioIconButton(icon("token"), "토큰 고르기", () => {
    openTokenMenu({
      property: name.value,
      anchor: button,
      tokens,
      pick(text) {
        const {start, end} = segmentAt(value.value, caret);
        pick(value.value.slice(0, start) + text + value.value.slice(end));
      }
    });
  }, {class: "ui-icon-quiet ui-icon-compact token-pick"});
  const sync = () => {
    const none = !tokenCandidates(name.value, tokens).length;
    button.disabled = none;
    button.dataset.tip =
        none ? (tokens()?.length ? "이 속성에 맞는 토큰이 없어요" : "라이브러리 토큰이 없어요") : "토큰 고르기";
  };
  name.addEventListener("input", sync);
  sync();
  return button;
}
