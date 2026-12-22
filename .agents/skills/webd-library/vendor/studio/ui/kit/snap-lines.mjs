// snap-lines.mjs — 상자를 다른 상자의 가장자리·가운데에 맞추거나 같은 간격으로 놓는 계산(DOM 없음).
//
// 상자는 {left, top, right, bottom}. 단위는 부르는 쪽 좌표 그대로다(화면 6px에서 붙이려면 limit에 6 / 배율).
// snapToBoxes가 돌려주는 x·y는 더 옮길 거리이고, 붙을 선이 없는 축은 null이다(0은 이미 맞아 있다는 뜻).
// alignBoxes·distributeBoxes는 상자마다 옮길 거리를 받은 순서대로 돌려준다.
// guides는 그릴 선: axis "x"는 가로 위치 at에 선 세로선, "y"는 세로 위치 at에 누운 가로선. from~to가 선의 양 끝이다.

const AXES = {
  x: {start: "left", end: "right", from: "top", to: "bottom"},
  y: {start: "top", end: "bottom", from: "left", to: "right"},
};
const SAME_LINE = 0.05;

/** 한 축에서 맞출 수 있는 세 자리: 앞 가장자리·가운데·뒤 가장자리 */
export function boxLines(box, axis) {
  const {start, end} = AXES[axis];
  return [box[start], (box[start] + box[end]) / 2, box[end]];
}

/**
 * box를 targets에 맞춘다. 축마다 가장 가까운 선 하나를 고른다.
 * lines로 움직이는 자리를 정한다. 안 주면 세 자리 모두, 크기 조절처럼 한 변만 움직이면 {x: [right]}, 빈 축은 맞추지 않는다.
 */
export function snapToBoxes(box, targets, limit, lines = {
  x: boxLines(box, "x"),
  y: boxLines(box, "y")
}) {
  const shift = {x: null, y: null};
  for (const axis of ["x", "y"]) {
    const edges = targets.flatMap(target => boxLines(target, axis));
    for (const line of lines[axis] || []) {
      for (const edge of edges) {
        const distance = edge - line, best = shift[axis];
        if (Math.abs(distance) <= limit && (best === null || Math.abs(distance) < Math.abs(best)))
          shift[axis] = distance;
      }
    }
  }
  const dx = shift.x ?? 0, dy = shift.y ?? 0;
  const moved = {left: box.left + dx, right: box.right + dx, top: box.top + dy, bottom: box.bottom + dy};
  const guides = [];
  for (const axis of ["x", "y"]) {
    if (shift[axis] === null) continue;
    const {from, to} = AXES[axis];
    for (const line of lines[axis]) {
      const at = line + shift[axis];
      const touching = targets.filter(target => boxLines(target, axis).some(edge => Math.abs(edge - at) < SAME_LINE));
      if (!touching.length) continue;
      guides.push({
        axis,
        at,
        from: Math.min(moved[from], ...touching.map(target => target[from])),
        to: Math.max(moved[to], ...touching.map(target => target[to]))
      });
    }
  }
  return {...shift, guides};
}

/** 상자들을 모두 감싸는 상자 */
export function unionBox(boxes) {
  return {
    left: Math.min(...boxes.map(box => box.left)),
    top: Math.min(...boxes.map(box => box.top)),
    right: Math.max(...boxes.map(box => box.right)),
    bottom: Math.max(...boxes.map(box => box.bottom))
  };
}

/** 묶음 전체의 앞("start")·가운데("center")·뒤("end")에 모든 상자를 맞춘다. */
export function alignBoxes(boxes, axis, line) {
  const index = ["start", "center", "end"].indexOf(line), at = boxLines(unionBox(boxes), axis)[index];
  return boxes.map(box => at - boxLines(box, axis)[index]);
}

/**
 * 맨 앞에서 시작하는 상자와 맨 뒤에서 끝나는 상자는 두고 사이 간격을 똑같이 나눈다. 자리가 모자라면 같은 만큼씩 겹친다.
 * 끝 상자를 먼저 고르므로 겹쳐 있던 상자는 시작점 순서가 바뀔 수 있다. 겹치는 폭이 가장 작은 상자보다 크면
 * 나눈 뒤의 화면 순서가 놓은 순서와 어긋나 간격이 같지 않으므로 null을 돌려준다.
 */
export function distributeBoxes(boxes, axis) {
  const {start, end} = AXES[axis], shifts = boxes.map(() => 0), sizes = boxes.map(box => box[end] - box[start]);
  const [first, ...rest] =
      [...boxes.keys()].sort((a, b) => boxes[a][start] - boxes[b][start] || boxes[a][end] - boxes[b][end]);
  const last = rest.reduce((found, index) => boxes[index][end] >= boxes[found][end] ? index : found);
  const filled = sizes.reduce((sum, size) => sum + size, 0);
  const gap = (boxes[last][end] - boxes[first][start] - filled) / (boxes.length - 1);
  if (gap + Math.min(...sizes) < -SAME_LINE) return null;
  let at = boxes[first][start];
  for (const index of [first, ...rest.filter(index => index !== last), last]) {
    shifts[index] = at - boxes[index][start];
    at += sizes[index] + gap;
  }
  return shifts;
}
