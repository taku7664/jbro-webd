// element-css.mjs — 캔버스에서 바꾼 위치·크기를 CSS에 적는다. 이동(element-move.mjs)과 크기 조절(element-resize.mjs)이 함께 쓴다.
//
// 값: 단위와 토큰을 지킨다. 12px은 숫자를 바꾸고, 50%·var(--x)는 calc(50% + 12px)처럼 바뀐 거리만 더한다.
// 자리: 그 요소 하나에만 걸리는 규칙 → 그 요소만 가리키는 새 규칙 → style 속성 순서로 적는다.
//       여러 요소가 함께 쓰는 규칙은 고치지 않는다. 고른 요소만 바뀌어야 한다.
// 우선순위: 그 속성에 !important가 걸려 있으면 새 값도 !important로 적는다. 빼면 손을 떼는 순간 옛 값이 이긴다.
//
// 끄는 요소 하나(item): { node, styleText(원래 style 속성), fixed: [[속성, 값]](함께 적을 값), changes }
// changes: [{ name, base(지금 값), shift(값) → 새 값, isChanged, isComputed(규칙에 적힌 값 대신 base에서 계산) }]

import {parseCss, setDecl, insertDecl, splitSelectors} from "./css-model.mjs";
import {matchableSelector} from "./structure.mjs";

const SIDES = ["left", "right", "top", "bottom"];
const SIDE_SHORTHAND = "inset";
const PSEUDO_ELEMENT = /::|:(before|after)\b/;
const IMPORTANT = /\s*!important\s*$/i;

export const round = (number, digits) => Number(number.toFixed(digits)) || 0;
export const toPx = number => round(number, 2) === 0 ? "0" : round(number, 2) + "px";

/** CSS 길이에 delta(px)를 더한다. px이 아니면 원래 식을 남기고 calc()로 더하며, 다시 더해도 calc()가 겹치지 않는다. */
export function shiftLength(value, delta) {
  const text = String(value).trim();
  if (!delta) return text;
  const plain = /^([+-]?\d*\.?\d+)(px)?$/i.exec(text);
  if (plain) return toPx(Number(plain[1]) + delta);
  const sum = /^calc\(([\s\S]+) ([+-]) (\d*\.?\d+)px\)$/i.exec(text);
  const base = sum ? sum[1] : text;
  const offset = round((sum ? Number(sum[2] + sum[3]) : 0) + delta, 2);
  if (!offset) return /^[\w.%-]+$|^[\w-]+\([^()]*\)$/.test(base) ? base : `calc(${base})`;
  return `calc(${base} ${offset < 0 ? "-" : "+"} ${Math.abs(offset)}px)`;
}

/** translate 속성 값에 x·y를 더한다. */
export function shiftTranslate(value, {x, y}) {
  const text = String(value).trim();
  const parts = text === "none" ? [] : text.match(/(?:[^\s()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/g) || [];
  return [shiftLength(parts[0] || "0", x), shiftLength(parts[1] || "0", y), ...parts.slice(2)].join(" ");
}

/** 길이를 더할 수 있는 값인가. auto·fit-content 같은 낱말에는 더할 수 없다. */
export const isLength = value => !/^[a-z-]*$|fit-content/i.test(String(value).trim());

const isImportant = decl => IMPORTANT.test(decl.value);
/** 값만 바꾸고 !important는 남긴다. */
const shiftDecl = (decl, shift) => shift(decl.value.replace(IMPORTANT, "")) + (isImportant(decl) ? " !important" : "");

/** 규칙에서 name의 값을 정하는 선언(마지막 것, !important가 먼저). left 뒤에 온 inset처럼 묶음 속성이 덮으면 그 묶음을 돌려준다. */
function decidingDecl(rule, name) {
  const names = SIDES.includes(name) ? [name, SIDE_SHORTHAND] : [name];
  const found = rule.decls.filter(decl => !decl.disabled && names.includes(decl.name.toLowerCase()));
  return found.findLast(isImportant) ?? found.at(-1);
}

/**
 * 선언을 적은 새 CSS 목록을 돌려준다. 원문은 바꾼 자리만 고친다.
 * edits: { block, rule(규칙 번호), name, value } 또는 새 규칙 { block, selector, decls: [[name, value]] }
 */
export function applyEdits(styles, edits) {
  const next = styles.slice();
  for (const {block, rule: index, name, value, selector, decls} of edits) {
    const text = next[block];
    if (selector) {
      const lines = decls.map(([property, content]) => `  ${property}: ${content};\n`).join("");
      const isLineStart = /\n\s*$/.test(text);
      next[block] = text + (isLineStart ? "" : "\n") + selector + " {\n" + lines + "}\n";
      continue;
    }
    const rule = parseCss(text).rules[index], decl = decidingDecl(rule, name);
    next[block] =
        decl?.name.toLowerCase() === name ? setDecl(text, decl, decl.name, value) : insertDecl(text, rule, name, value);
  }
  return next;
}

/** 끌기 시작할 때의 요소 */
export const trackElement = node => ({node, styleText: node.getAttribute("style"), fixed: [], changes: []});

export function restoreStyle({node, styleText}) {
  // Chromium은 style 객체로 바꾼 직후 속성을 지우면 빈 style=""을 남긴다. 먼저 적어 두면 지워진다.
  node.setAttribute("style", styleText ?? "");
  if (styleText === null) node.removeAttribute("style");
}

/** 저장하지 않는 미리보기. 원문 CSS는 손을 뗄 때 한 번만 바꾼다. */
export function previewChanges({node, fixed}, changes) {
  const set = (name, value) => node.style.setProperty(name, value, "important");
  set("transition", "none");
  set("animation-play-state", "paused");  // 둥둥 뜨는 요소도 멈춘 자리에서 잰다
  for (const [name, value] of fixed)
    set(name, value);
  for (const {name, base, shift} of changes)
    set(name, shift(base));
}

/** 키프레임이 정하는 속성은 CSS를 고쳐도 애니메이션 값이 이긴다. */
export function isAnimated(node, names) {
  return node.getAnimations().some(
      animation => animation.transitionProperty === undefined &&
          animation.effect.getKeyframes().some(frame => names.some(name => name in frame)));
}

/** 바뀐 값을 저장할 CSS에 적는다. @param {object} view 편집기 상태와 저장 함수 @returns {function(object[], string): void} */
export function createCssWriter(view) {
  const {S, nowLocal, label, pathOf, modelAt, matchedRules, applyStyles, record, afterChange, mutate} = view;

  const matchesOnly = (selector, node) => {
    try {
      const found = node.ownerDocument.querySelectorAll(selector);
      return found.length === 1 && found[0] === node;
    } catch {
      return false;
    }
  };
  /** 상태(:hover 등)를 뗀 선택자로도 이 요소 하나만 걸리는가 */
  function isOwnRule(rule, node) {
    const parts = splitSelectors(rule.selector);
    if (parts.some(part => PSEUDO_ELEMENT.test(part))) return false;
    const plain = parts.map(matchableSelector);
    return plain.every(Boolean) && matchesOnly(plain.join(","), node);
  }
  const isStateless = rule => splitSelectors(rule.selector).every(part => part === matchableSelector(part));
  function ownSelector(node) {
    const classes = [...node.classList].map(name => "." + CSS.escape(name)).join("");
    return [node.id && "#" + CSS.escape(node.id), classes].find(selector => selector && matchesOnly(selector, node));
  }

  /** 새 값도 !important여야 이기는가. style 속성에 적을 때는 상태 규칙까지 넘긴다. 따로 고칠 수 없어서 이겨야 한다. */
  function isForced(matches, node, name) {
    if (node.style.getPropertyPriority(name)) return true;
    return matches.some(({rule}) => {
      const decl = decidingDecl(rule, name);
      return decl && isImportant(decl);
    });
  }

  /** 규칙에 적을 변경 목록. 규칙으로 이 요소만 바꿀 수 없으면 null(style 속성에 적는다). */
  function planEdits(styles, {node, fixed, changes}) {
    const matches = matchedRules(node, styles.map(text => parseCss(text)));
    const active = matches.filter(match => !match.state);
    const home = active.find(({rule}) => !rule.media.length && isStateless(rule) && isOwnRule(rule, node));
    const own = ownSelector(node), edits = [], created = new Map();
    const create = (selector, name, value) => created.set(selector, [...(created.get(selector) ?? []), [name, value]]);
    function write(match, name, plain) {
      const value = isForced(active, node, name) ? plain + " !important" : plain;
      if (match)
        edits.push({block: match.bi, rule: match.rule.index, name, value});
      else
        create(own, name, value);
    }
    /** 눌림·호버가 따로 정한 값도 같은 거리만큼 바꾼다. 두면 그 상태에서 옛 자리·옛 크기로 튄다. */
    function writeState({bi, rule}, name, shift) {
      const decl = decidingDecl(rule, name);
      if (decl?.name.toLowerCase() !== name || !isLength(decl.value.replace(IMPORTANT, ""))) return;
      const value = shiftDecl(decl, shift);
      if (isOwnRule(rule, node)) {
        edits.push({block: bi, rule: rule.index, name, value});
        return;
      }
      // 함께 쓰는 상태 규칙은 두고, 같은 상태에서 이 요소만 이기는 규칙을 더한다. 전에 더했으면 그 규칙이 위에서 바뀐다.
      const parts = splitSelectors(rule.selector);
      if (rule.media.length || parts.some(part => PSEUDO_ELEMENT.test(part))) return;
      const selector = parts.map(part => part + own).join(", ");
      if (!matches.some(match => match.rule.selector === selector)) create(selector, name, value);
    }
    for (const [name, value] of fixed)
      write(home, name, value);
    for (const {name, base, shift, isComputed} of changes.filter(change => change.isChanged)) {
      if (node.style.getPropertyValue(name)) return null;
      const owners = active.filter(({rule}) => decidingDecl(rule, name));
      const owner = owners.find(({rule}) => isImportant(decidingDecl(rule, name))) ?? owners[0];
      const decl = owner && decidingDecl(owner.rule, name), written = decl?.value.replace(IMPORTANT, "");
      const isWritten = decl?.name.toLowerCase() === name && !isComputed && isLength(written);
      const target = owner && isOwnRule(owner.rule, node) ? owner : home;
      write(target, name, shift(isWritten ? written : base));
      if (target && !isStateless(target.rule)) continue;
      for (const match of matches.filter(({state}) => state))
        writeState(match, name, shift);
    }
    if (created.size && (!own || !styles.length)) return null;
    return [...edits, ...[...created].map(([selector, decls]) => ({block: styles.length - 1, selector, decls}))];
  }

  const computedOf = ({node, fixed, changes}) => {
    const style = node.ownerDocument.defaultView.getComputedStyle(node);
    return [...fixed.map(([name]) => name), ...changes.map(({name}) => name)]
        .map(name => style.getPropertyValue(name))
        .join("|");
  };
  /**
   * 원래 스타일로 돌리고, 놓은 순간의 값에서 다시 더한 도착 값을 돌려준다.
   * 조작하는 동안 미디어 조건이나 스크립트가 값을 바꿨으면 시작할 때 잰 값과 견줄 때 어긋난다.
   */
  function settle(item) {
    restoreStyle(item);
    item.node.style.setProperty("transition", "none", "important");  // 되돌아가는 중간 값을 읽지 않게 한다
    const style = item.node.ownerDocument.defaultView.getComputedStyle(item.node);
    const specified = item.node.computedStyleMap();
    for (const change of item.changes) {
      const value = change.name === "translate" ? style.translate : String(specified.get(change.name));
      if (!change.isComputed && (change.name === "translate" || isLength(value))) change.base = value;
    }
    previewChanges(item, item.changes);
    const target = computedOf(item);
    restoreStyle(item);
    return target;
  }
  const writeStyles = (styles, items) =>
      items.reduce((current, item) => applyEdits(current, planEdits(current, item)), styles);

  return function commit(items, kind) {
    const before = S.styles, targets = items.map(settle);
    const byRule = items.filter(item => planEdits(before, item));
    let inRules = byRule;
    if (byRule.length) {
      // 다른 규칙이 이겨서 끌던 값이 되지 않는 요소는 style 속성으로 넘긴다.
      for (const {node} of byRule)
        node.style.setProperty("transition", "none", "important");
      S.styles = writeStyles(before, byRule);
      applyStyles();
      inRules = byRule.filter(item => computedOf(item) === targets[items.indexOf(item)]);
      byRule.forEach(restoreStyle);
    }
    const styles = inRules.length === byRule.length ? S.styles : writeStyles(before, inRules);
    S.styles = before;
    const inline = items.filter(item => !inRules.includes(item));
    const detail = {label: items.map(({node}) => label(node)).join(", ")};
    if (!inline.length) {
      record(before);
      S.styles = styles;
      S.log.push({at: nowLocal(), kind, ...detail});
      afterChange();
      return;
    }
    const models = items.map(({node}) => modelAt(pathOf(node)));
    const parsed = before.map(text => parseCss(text));
    const isSaved = mutate(kind, () => {
      S.styles = styles;
      for (const item of inline) {
        const {style} = models[items.indexOf(item)], matches = matchedRules(item.node, parsed);
        const set = (name, value) =>
            style.setProperty(name, value, isForced(matches, item.node, name) ? "important" : "");
        for (const [name, value] of item.fixed)
          set(name, value);
        for (const {name, base, shift, isComputed} of item.changes.filter(change => change.isChanged)) {
          const written = style.getPropertyValue(name);
          set(name, shift(written && !isComputed && isLength(written) ? written : base));
        }
      }
      return {select: models.at(-1), others: models.slice(0, -1)};
    }, detail);
    if (!isSaved) applyStyles();
  };
}
