// breakpoint-bar.mjs — 캔버스 위 브레이크포인트 막대. 폭을 고르면 미리보기 폭(#vp)이 바뀌고,
// 끝 버튼으로 다른 폭을 나란히 본다(Webflow 브레이크포인트 막대·캔버스 펼치기).
import {studioElement as el, radioChoiceGroup, studioIconButton} from "/kit/studio-ui.mjs";
import {icon as uiIcon} from "/kit/icons.mjs";

/**
 * @param {{$: Function, responsive: {on: () => boolean, toggle: () => void}}} view
 * @returns {{render: () => void}}
 */
export function createBreakpointBar({$, responsive}) {
  function render() {
    const sel = $("vp"), root = $("bp-bar");
    if (!sel.options.length) return;
    const choices = [...sel.options].map(option => ({
                                           value: option.value,
                                           label: option.textContent,
                                           attrs: {class: "ui-choice bp-cell", "data-tip": option.textContent},
                                           content: [option.value]
                                         }));
    const group = radioChoiceGroup("미리보기 폭", "bp-cells", choices, sel.value, value => {
      sel.value = value;
      sel.dispatchEvent(new Event("change"));
    }, next => root.querySelector(`.bp-cell[aria-checked="true"]`)?.focus());
    const side = studioIconButton(uiIcon("layout-sheet"), "다른 폭 나란히 보기", () => responsive.toggle(), {
      class: "ui-icon-quiet ui-icon-compact bp-side",
      "aria-pressed": String(responsive.on())
    });
    root.replaceChildren(el("i", {class: "bp-icon", "aria-hidden": "true"}, uiIcon("viewport")), group, side);
  }
  return {render};
}
