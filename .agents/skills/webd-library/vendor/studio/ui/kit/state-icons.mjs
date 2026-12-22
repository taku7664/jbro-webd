// 기본·포커스·토글은 타임라인과 메뉴에서 같은 도형을 사용한다.
export const stateShapes = {
  "state-focus":
      "<path d=\"M9 4H5v4m10-4h4v4M5 16v4h4m10-4v4h-4\"/><rect x=\"8.5\" y=\"9\" width=\"7\" height=\"6\" rx=\"1\"/>",
  "state-on":
      "<rect x=\"2.5\" y=\"6.5\" width=\"19\" height=\"11\" rx=\"5.5\"/><circle cx=\"15.8\" cy=\"12\" r=\"3\" fill=\"currentColor\" stroke=\"none\"/>",
  "state-down": "<path d=\"M12 3v10m-4-4 4 4 4-4M4 16v3h16v-3\"/>",
  "state-disabled": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"M6.5 6.5l11 11\"/>",
};
const names = new Map(Object.entries({
  normal: "state-base",
  focus: "state-focus",
  "focus-visible": "state-focus",
  pressed: "state-on",
  hover: "pick",
  active: "state-down",
  checked: "check",
  selected: "select",
  disabled: "state-disabled",
  expanded: "chevron-down",
  open: "folder-open",
  current: "dot"
}));
export function stateIconName(key) {
  return names.get(key);
}
