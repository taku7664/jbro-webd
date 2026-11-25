// 한 항목이 한 탭이다. 기존 패널의 DOM은 제자리에 두고 도킹 시 화면 좌표만 바꾼다.
export const panels = {
  tree: { title: "계층", selector: ".tree-panel" },
  canvas: { title: "캔버스", selector: ".stage-wrap" },
  rules: { title: "스타일" },
  css: { title: "CSS" },
  export: { title: "내보내기" },
  comments: { title: "코멘트" },
  versions: { title: "버전" },
  guidelines: { title: "지침" },
};
export const panelKeys = Object.keys(panels);
