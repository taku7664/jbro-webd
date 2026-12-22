// layout-model.mjs — 레이아웃 편집 계산(입출력 없음). 편집기 레이아웃 구역·캔버스 격자 선과 테스트(Node)가 함께 쓴다.

/** 계산된 스타일에서 지금 배치. @param {CSSStyleDeclaration} cs */
export function layoutOf(cs) {
  const display = cs.display;
  const mode = /flex/.test(display) ? (/column/.test(cs.flexDirection) ? "column" : "row") :
      /grid/.test(display)          ? "grid" :
                                      "none";
  const columns = mode === "grid" ? cs.gridTemplateColumns.split(/\s+(?![^(]*\))/).filter(Boolean).length : 0;
  return {
    mode,
    gap: cs.columnGap === "normal" ? "0px" : cs.columnGap,
    align: cs.alignItems === "normal" ? "stretch" : cs.alignItems.replace(/^(start|end)$/, "flex-$1"),
    justify: cs.justifyContent === "normal" ? "flex-start" : cs.justifyContent.replace(/^(start|end)$/, "flex-$1"),
    wrap: cs.flexWrap === "wrap",
    columns
  };
}

/** 배치를 바꿀 때 적을 선언들 */
export function modeDecls(mode, columns = 2) {
  if (mode === "none") return [["display", "block"]];
  if (mode === "grid") return [["display", "grid"], ["grid-template-columns", `repeat(${columns}, minmax(0, 1fr))`]];
  return [["display", "flex"], ["flex-direction", mode]];
}

/**
 * 격자 선(트랙 사이 칸)을 콘텐츠 상자 기준 좌표로. 트랙 값은 계산된 px 목록이다.
 * @param {{left: number, top: number}} origin 콘텐츠 상자 왼쪽 위 @param {string} columns 계산된 grid-template-columns
 * @param {string} rows 계산된 grid-template-rows @param {number} columnGap @param {number} rowGap
 * @param {{width: number, height: number}} size 콘텐츠 상자 크기
 * @returns {{left: number, top: number, width: number, height: number}[]} 열·행 트랙 사각형
 */
export function gridTracks(origin, columns, rows, columnGap, rowGap, size) {
  const sizes = text => String(text).split(/\s+/).map(parseFloat).filter(Number.isFinite);
  const out = [];
  let x = origin.left;
  for (const width of sizes(columns)) {
    out.push({left: x, top: origin.top, width, height: size.height});
    x += width + columnGap;
  }
  let y = origin.top;
  for (const height of sizes(rows)) {
    out.push({left: origin.left, top: y, width: size.width, height});
    y += height + rowGap;
  }
  return out;
}
