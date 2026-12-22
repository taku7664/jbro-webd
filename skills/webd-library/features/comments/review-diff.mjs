// 양 끝의 공통 줄을 먼저 제거한다. 중간 구간은 LCS로 대조하고,
// 매우 큰 변경은 메모리 사용을 제한하려고 한 블록으로 표시한다.
export function lineDiff(before, after) {
  const a = before.split(/\r?\n/), b = after.split(/\r?\n/);
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start])
    start++;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  if (start === endA && start === endB) return before === after ? "" : "줄바꿈 형식 변경";
  const rows = endA - start, cols = endB - start, width = cols + 1;
  const lines = ["@@ -" + (start + 1) + "," + rows + " +" + (start + 1) + "," + cols + " @@"];
  if ((rows + 1) * width > 2_000_000) {
    return lines.concat(a.slice(start, endA).map(s => "- " + s), b.slice(start, endB).map(s => "+ " + s)).join("\n");
  }
  const lengths = new Uint32Array((rows + 1) * width);
  for (let i = rows - 1; i >= 0; i--)
    for (let j = cols - 1; j >= 0; j--) {
      const k = i * width + j;
      lengths[k] =
          a[start + i] === b[start + j] ? 1 + lengths[k + width + 1] : Math.max(lengths[k + 1], lengths[k + width]);
    }
  let i = 0, j = 0;
  while (i < rows || j < cols) {
    if (i < rows && j < cols && a[start + i] === b[start + j]) {
      lines.push("  " + a[start + i++]);
      j++;
    } else if (i < rows && (j === cols || lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]))
      lines.push("- " + a[start + i++]);
    else
      lines.push("+ " + b[start + j++]);
  }
  return lines.join("\n");
}
