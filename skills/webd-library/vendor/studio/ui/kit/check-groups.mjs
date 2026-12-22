import {studioElement as el} from "./studio-ui.mjs";

/** @param {HTMLInputElement} box @param {number} picked @param {number} total */
export function syncCheckAll(box, picked, total) {
  box.checked = total > 0 && picked === total;
  box.indeterminate = picked > 0 && picked < total;
  box.disabled = total === 0;
}

/**
 * 접는 분류와 하위 일괄 선택. 체크 상태는 하위 항목에서만 계산하고, 접기·펼치기는 선택을 바꾸지 않는다.
 * @param {{key: string, label: string, items: string[]}[]} groups @param {(values: object) => void} [onChange]
 * @param {{checked?: boolean, allLabel?: string}} [options] checked는 처음 상태, allLabel을 주면 맨 위에 모든 분류를
 *   한꺼번에 고르는 줄을 둔다
 * @returns {{root: HTMLElement, values: () => Record<string, number[]>}} values는 분류별로 고른 항목의 순번
 */
export function checkGroups(groups, onChange = () => {}, {checked = true, allLabel = ""} = {}) {
  const root = el("div", {class: "ui-check-groups"});
  const lists = new Map();
  const checkbox = label => el("input", {class: "ui-checkbox", type: "checkbox", "aria-label": label});
  const picked = boxes => boxes.filter(box => box.checked).length;
  function values() {
    return Object.fromEntries([...lists].map(([key, list]) => [key, list.flatMap((box, i) => box.checked ? [i] : [])]));
  }
  // 하위 항목 여럿을 한꺼번에 고르는 체크와 선택 수
  function summaryRow(tag, label, boxes) {
    const all = checkbox(label === allLabel ? label + " 선택" : label + " 전체 선택"),
          count = el("span", {class: "ui-badge"});
    const sync = () => {
      syncCheckAll(all, picked(boxes), boxes.length);
      count.textContent = picked(boxes) + " / " + boxes.length;
    };
    all.onclick = e => e.stopPropagation();
    all.onchange = () => {
      for (const box of boxes)
        box.checked = all.checked;
      changed();
    };
    return {row: el(tag, {}, all, el("span", {text: label}), count), sync};
  }
  const syncs = [];
  function changed(isUser = true) {
    for (const sync of syncs)
      sync();
    if (isUser) onChange(values());
  }
  for (const {key, label, items} of groups) {
    const rows = el("div", {class: "ui-check-items"});
    const boxes = items.map(name => {
      const box = checkbox(name);
      box.checked = checked;
      rows.append(el("label", {}, box, el("span", {text: name})));
      return box;
    });
    lists.set(key, boxes);
    const {row, sync} = summaryRow("summary", label, boxes);
    syncs.push(sync);
    rows.onchange = () => changed();
    root.append(el("details", {class: "ui-disclosure", "data-group": key}, row, rows));
  }
  if (allLabel) {
    const {row, sync} = summaryRow("div", allLabel, [...lists.values()].flat());
    row.className = "ui-check-all";
    syncs.push(sync);
    root.prepend(row);
  }
  changed(false);
  return {root, values};
}
