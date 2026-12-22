import {studioElement as el} from "/kit/studio-ui.mjs";
import {
  parseCss,
  setDecl,
  insertDecl,
  specificity,
  cmpSpec,
  splitSelectors,
  varRefs,
  countVarUses,
  nudge,
  lineOf
} from "./css-model.mjs";
import {icon as uiIcon} from "/kit/icons.mjs";
import {detachPointer, rewriteStateSelector} from "./states.mjs";
import {pointerDrag} from "/kit/pointer-drag.mjs";
import {alignRow} from "./align-row.mjs";
import {createLayoutSection} from "./layout-section.mjs";
import {colorSwatches} from "./color-swatches.mjs";
import {tokenPickerButton} from "./token-picker.mjs";
import {createStyleSections} from "./style-sections.mjs";

/** 규칙 찾기 @param {object} view @returns {object} */
export function createStylePanel(view) {
  const {
    $,
    S,
    STATE_PSEUDO,
    nowLocal,
    record,
    afterChange,
    applyStyles,
    modelAt,
    flash,
    mutate,
    setTextAt,
    select,
    boxOf,
    label,
    updateState,
    scheduleDraft,
    showTab
  } = view;
  const layout = createLayoutSection({
    S,
    matchedRules: (...args) => matchedRules(...args),
    record,
    afterChange,
    nowLocal,
    flash,
    label,
    tokens: () =>
        (S.tokens?.list ?? []).filter(token => token.type === "dimension" && /^(gap|space)\./.test(token.path))
  });
  const sections = createStyleSections({
    S,
    layout,
    flash,
    label,
    mutate,
    modelAt,
    get win() {
      return view.win;
    },
    masters: () => view.masters(),
    openFile: file => view.openFile(file),
    setPreviewState: key => view.setPreviewState(key)
  });
  // ---------- 규칙 찾기 ----------

  function mediaOk(conds) {
    return conds.every((c) => {
      const m = /^@(media|supports)\b\s*([\s\S]+)$/i.exec(c.trim());
      if (!m) return true;
      try {
        return m[1].toLowerCase() === "media" ? view.win.matchMedia(m[2]).matches : view.win.CSS.supports(m[2]);
      } catch {
        return true;
      }
    });
  }
  /** el에 걸린 규칙. 명시도 높은 것·나중 것이 먼저. state: :hover 같은 상태일 때만 걸리는 규칙 */
  function matchedRules(el, parsed) {
    const out = [];
    parsed.forEach(({rules}, bi) => {
      for (const rule of rules) {
        if (!mediaOk(rule.media)) continue;
        let best = null, state = null;
        for (const part of splitSelectors(rule.selector)) {
          if (/::/.test(part)) continue;
          const live = rewriteStateSelector(part);
          try {
            if (el.matches(S.isPointerDetached ? detachPointer(live) : live)) {
              const sp = specificity(part);
              if (!best || cmpSpec(sp, best) > 0) best = sp;
            } else {
              const pseudos = part.match(STATE_PSEUDO);
              if (pseudos) {
                const bare = part.replace(STATE_PSEUDO, "").trim();
                if (bare && !/[>+~]$/.test(bare) && el.matches(bare)) state = state || pseudos.join("");
              }
            }
          } catch { /* 브라우저가 모르는 선택자 */
          }
        }
        if (best)
          out.push({bi, rule, spec: best, order: bi * 1e6 + rule.index, state: null});
        else if (state)
          out.push({bi, rule, spec: [0, 0, 0], order: bi * 1e6 + rule.index, state});
      }
    });
    out.sort((a, b) => (a.state ? 1 : 0) - (b.state ? 1 : 0) || cmpSpec(b.spec, a.spec) || b.order - a.order);
    return out;
  }
  /** 같은 속성이 여러 규칙에 있으면 이긴 것 하나만 남기고 나머지를 '덮임'으로 표시할 키 집합 */
  function overridden(matches) {
    const winner = new Map();
    const all = [];
    for (const m of matches) {
      if (m.state) continue;
      m.rule.decls.map((d, di) => [d, di]).reverse().forEach(([d, di]) => {
        if (!d.disabled)
          all.push(
              {key: `${m.bi}:${m.rule.index}:${di}`, name: d.name.toLowerCase(), imp: /!important\s*$/i.test(d.value)});
      });
    }
    for (const x of all) {
      const w = winner.get(x.name);
      if (!w || (x.imp && !w.imp)) winner.set(x.name, x);
    }
    return new Set(all.filter((x) => winner.get(x.name) !== x).map((x) => x.key));
  }
  function tokenDefs(parsed) {
    const defs = new Map();
    parsed.forEach(({rules}, bi) => {
      for (const rule of rules) {
        if (!mediaOk(rule.media)) continue;
        if (!splitSelectors(rule.selector).some((p) => p === ":root" || p === "html")) continue;
        rule.decls.forEach((d, di) => {
          if (!d.disabled && d.name.startsWith("--")) defs.set(d.name, {bi, rule, di, decl: d});
        });
      }
    });
    return defs;
  }

  // ---------- 스타일 패널 ----------

  function renderPanel() {
    if (view.visiblePanels.has("comments")) view.review.selectionChanged();
    view.popup?.selectionChanged();
    if (S.editing) return;
    const root = $("rules");
    const keep = document.activeElement?.dataset?.key;
    root.replaceChildren();
    const target = S.selected && S.selected.isConnected ? S.selected : null;
    $("hint").hidden = Boolean(target);
    if (!target) return;
    const parsed = S.styles.map((t) => parseCss(t));
    const matches = matchedRules(target, parsed);
    const over = overridden(matches);
    const defs = tokenDefs(parsed);
    const cs = view.win.getComputedStyle(target);

    const nodes = view.selectedElements().filter(node => node !== view.doc.body);
    if (nodes.length > 1) root.append(alignRow(nodes, view.elementMove.arrange));

    // 경로
    const chain = [];
    for (let n = target; n && n !== view.doc.documentElement; n = n.parentElement)
      chain.unshift(n);
    root.append(
        el("ol", {class: "crumbs", "aria-label": "요소 경로"},
           ...chain.map(
               (n) =>
                   el("li", {},
                      n === target ? el("span", {"aria-current": "true", text: label(n)}) :
                                     el("button", {type: "button", text: label(n), onclick: () => select(n)})))));

    const svgShape = target.namespaceURI === "http://www.w3.org/2000/svg" &&
        /^(path|rect|circle|ellipse|line|polyline|polygon)$/.test(target.localName);
    if (svgShape) {
      const path = S.selPath.slice();
      for (const [property, title] of [["fill", "채우기"], ["stroke", "선"]]) {
        const input = el("input", {class: "ui-input", type: "text", "aria-label": title, readonly: !S.struct.ok});
        input.value = target.style.getPropertyValue(property) || cs.getPropertyValue(property);
        input.onchange = () => {
          const value = input.value.trim();
          if (value && !CSS.supports(property, value)) {
            input.value = target.style.getPropertyValue(property) || cs.getPropertyValue(property);
            flash(title + " 값을 확인하세요.");
            return;
          }
          const model = modelAt(path);
          if (!model || model.style.getPropertyValue(property) === value) return;
          mutate("element-style", () => {
            if (value)
              model.style.setProperty(property, value);
            else
              model.style.removeProperty(property);
            return {select: model};
          }, {label: label(model), property, value});
        };
        root.append(el("label", {class: "text-row svg-paint"}, el("span", {class: "text-label", text: title}), input));
      }
    }
    // 글자 내용(자식 요소가 없는 요소만). 만든 텍스트·버튼의 글을 여기서 바꾼다.
    const VOID =
        /^(img|input|br|hr|meta|link|source|track|wbr|area|col|embed|param|textarea|select|svg|canvas|video|audio|iframe|script|style)$/i;
    if (!svgShape && S.struct.ok && target !== view.doc.body && !target.children.length && !VOID.test(target.tagName)) {
      const path = S.selPath.slice();
      const ta = el("input", {
        type: "text",
        class: "ui-input text-content",
        "data-key": "text-content",
        "aria-label": "글자 내용",
        spellcheck: "false",
        autocomplete: "off",
        placeholder: "(비어 있음)"
      });
      ta.value = target.textContent;
      ta.addEventListener("change", () => setTextAt(path, ta.value));
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          ta.blur();
        }
      });
      root.append(el("div", {class: "text-row"}, el("span", {class: "text-label", text: "내용"}), ta));
    }

    // 박스 모델 그림(편집할 수 없는 문서). 편집할 수 있으면 간격 섹션이 값을 고치는 상자를 그린다.
    const bx = S.editable ? null : boxOf(target);
    if (bx) {
      const v = (arr, cls) => ["t", "r", "b", "l"].map((s, i) => el("span", {class: `v ${s}`, text: fmt(arr[i])}));
      root.append(
          el("div", {
            class: "boxmodel",
            role: "img",
            "aria-label": `margin ${bx.m.map(fmt).join(" ")}, border ${bx.b.map(fmt).join(" ")}, padding ${
                bx.p.map(fmt).join(" ")}, 내용 ${fmt(bx.r.width - bx.b[1] - bx.b[3] - bx.p[1] - bx.p[3])}×${
                fmt(bx.r.height - bx.b[0] - bx.b[2] - bx.p[0] - bx.p[2])}`
          },
             el("div", {class: "bm bm-m"}, el("span", {class: "lbl", text: "margin"}), ...v(bx.m),
                el("div", {class: "bm bm-b"}, el("span", {class: "lbl", text: "border"}), ...v(bx.b),
                   el("div", {class: "bm bm-p"}, el("span", {class: "lbl", text: "padding"}), ...v(bx.p), el("div", {
                        class: "bm-c",
                        text: `${fmt(bx.r.width - bx.b[1] - bx.b[3] - bx.p[1] - bx.p[3])} × ${
                            fmt(bx.r.height - bx.b[0] - bx.b[2] - bx.p[0] - bx.p[2])}`
                      }))))));
    }

    if (!S.editable) {
      root.append(el(
          "p", {class: "note-chip", tabindex: "0", "data-tip": "편집 불가\n스크립트가 <style>을 바꾸는 컴포넌트예요."},
          uiIcon("lock"), "편집 불가"));
      return;
    }

    const css = [];
    // 이 요소가 쓰는 토큰
    const used = new Set();
    for (const m of matches)
      if (!m.state)
        for (const d of m.rule.decls)
          if (!d.disabled)
            for (const v of varRefs(d.value))
              used.add(v);
    if (used.size) {
      css.push(sectHead(
          "토큰", "token", "토큰\n이 요소가 쓰는 CSS 변수예요. 여기서 바꾸면 그 토큰을 쓰는 곳이 모두 바뀌어요."));
      const box = el("div", {class: "rule"});
      const list = el("ul", {class: "decls"});
      for (const name of used) {
        const def = defs.get(name);
        const project = S.tokens?.list?.find(token => token.name === name);
        if (!def && project) {
          list.append(el("li", {
            class: "note",
            "data-tip": `${name}\n라이브러리 토큰이에요. 토큰 탭에서 바꿀 수 있어요.`,
            text: `${name} · 라이브러리 토큰 ${project.css ?? ""}`
          }));
          continue;
        }
        if (!def) {
          list.append(el("li", {
            class: "note",
            "data-tip": `${name}\n이 컴포넌트의 CSS에서 정의를 찾지 못했어요.`,
            text: `${name} · 정의 없음`
          }));
          continue;
        }
        const uses = countVarUses(S.styles, name);
        list.append(declRow(
            def.bi, def.rule.index, def.di, def.decl,
            {extraText: `${uses}곳에서 씀 · ${def.rule.selector} · ${lineOf(S.styles[def.bi], def.decl.start)}행`}));
      }
      box.append(list);
      css.push(box);
    }

    css.push(sectHead(
        matches.length ? "걸린 규칙" : "걸린 규칙 없음", "rules",
        matches.length ?
            "걸린 규칙\n이 요소에 걸린 CSS 규칙이에요. 위쪽이 우선해요.\n줄 앞 체크를 끄면 /* 주석 */으로 남아요." :
            "걸린 규칙 없음\n이 요소에 걸린 CSS 규칙이 없어요."));
    for (const m of matches) {
      const parts = splitSelectors(m.rule.selector);
      const sel = el("span", {class: "sel"});
      parts.forEach((p, i) => {
        let hit = false;
        try {
          hit = target.matches(p);
        } catch {}
        if (i) sel.append(el("span", {class: "dim", text: ", "}));
        sel.append(hit || m.state ? document.createTextNode(p) : el("span", {class: "dim", text: p}));
      });
      const card = el(
          "section", {class: "rule"},
          el("header", {}, sel, el("button", {
               type: "button",
               class: "where ui-link",
               "data-tip": "CSS 원문에서 보기",
               onclick: () => {
                 showTab("css");
                 const source = $(`css-${m.bi}`);
                 source.focus();
                 const start = S.styles[m.bi].lastIndexOf(m.rule.selector, m.rule.bodyStart);
                 source.setSelectionRange(start >= 0 ? start : m.rule.bodyStart, m.rule.bodyStart);
                 source.scrollTop = Math.max(
                     0,
                     (lineOf(S.styles[m.bi], m.rule.bodyStart) - 3) * parseFloat(getComputedStyle(source).lineHeight));
               },
               text:
                   `${S.styles.length > 1 ? `스타일 ${m.bi + 1} · ` : ""}${lineOf(S.styles[m.bi], m.rule.bodyStart)}행`
             })),
          m.rule.media.length ? el("div", {class: "media", text: m.rule.media.join(" › ")}) : null,
          m.state ? el("div", {class: "media", text: `${m.state} 상태일 때만 적용`}) : null);
      if (m === matches[0])
        card.append(el(
            "div", {class: "decl-head", "aria-hidden": "true"}, el("span", {text: "속성"}), el("span", {text: "값"})));
      const list = el("ul", {class: "decls"});
      m.rule.decls.forEach(
          (d, di) =>
              list.append(declRow(m.bi, m.rule.index, di, d, {over: over.has(`${m.bi}:${m.rule.index}:${di}`), cs})));
      card.append(list);
      card.append(
          el("button", {
            type: "button",
            class: "add ui-control",
            "data-tip": "속성 추가",
            onclick: (e) => {
              const row = declRow(m.bi, m.rule.index, -1, {name: "", value: "", disabled: false}, {});
              list.append(row);
              row.querySelector(".nm").focus();
              e.currentTarget.hidden = true;
            }
          },
             uiIcon("plus"), "속성 추가"));
      css.push(card);
    }

    if (target.hasAttribute("style")) {
      css.push(
          el("p", {
            class: "note-chip",
            tabindex: "0",
            "data-tip": `style 속성\n${target.getAttribute("style")}\n이 탭에서는 고치지 않아요.`
          },
             uiIcon("info"), "style 속성 있음"));
    }

    root.append(...sections.render(
        target, cs, {layout: nodes.length <= 1 ? [layout.section(target, cs)].filter(Boolean) : [], css}));

    if (keep) {
      const k = root.querySelector(`[data-key="${CSS.escape(keep)}"]`);
      if (k) {
        k.focus();
        if (k.setSelectionRange) k.setSelectionRange(k.value.length, k.value.length);
      }
    }
  }
  /** 스타일 탭 구역 머리: 아이콘 + 짧은 이름, 설명은 툴팁 */
  function sectHead(title, ic, tip) {
    return el(
        "h3", {class: "sect pane-head", tabindex: tip ? "0" : null, "data-tip": tip || null}, uiIcon(ic),
        el("span", {text: title}));
  }
  const fmt = (n) => {
    const r = Math.round(n * 10) / 10;
    return r === 0 ? "–" : String(r);
  };

  /** 입력칸 안 x 좌표 → 글자 위치(값 칸 끌기에서 어느 숫자를 바꿀지 정할 때) */
  let measureCtx = null;
  function charIndexAt(input, clientX) {
    measureCtx ||= document.createElement("canvas").getContext("2d");
    const cs = getComputedStyle(input);
    measureCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const r = input.getBoundingClientRect();
    const x = clientX - r.left - parseFloat(cs.paddingLeft) - parseFloat(cs.borderLeftWidth) + input.scrollLeft;
    const v = input.value;
    for (let i = 0; i < v.length; i++) {
      const mid = (measureCtx.measureText(v.slice(0, i)).width + measureCtx.measureText(v.slice(0, i + 1)).width) / 2;
      if (x < mid) return i;
    }
    return v.length;
  }

  /** 선언 한 줄. di가 -1이면 새로 더하는 줄 */
  function declRow(bi, ri, di, decl, {over = false, cs = null, extraText = ""}) {
    const keyBase = `${bi}:${ri}:${di}`;
    const li = el("li", {
      class: `decl${decl.disabled ? " off" : ""}${over ? " over" : ""}`,
      "data-tip": over ? "우선순위가 높은 규칙에서 같은 속성을 지정했어요." : null
    });
    const cb = el("input", {
      type: "checkbox",
      class: "ui-checkbox",
      "aria-label": `${decl.name || "새 속성"} 켜기/끄기`,
      "data-tip": "켜기/끄기\n끄면 /* 주석 */으로 남아요."
    });
    cb.checked = !decl.disabled;
    cb.disabled = di < 0;
    const nm = el("input", {
      type: "text",
      class: "ui-input ui-input-quiet nm",
      spellcheck: "false",
      autocomplete: "off",
      "aria-label": "속성 이름",
      "data-key": keyBase + ":n",
      placeholder: "속성"
    });
    const vl = el("input", {
      type: "text",
      class: "ui-input vl",
      spellcheck: "false",
      autocomplete: "off",
      "aria-label": `${decl.name || "새 속성"} 값`,
      "data-key": keyBase + ":v",
      placeholder: "값"
    });
    nm.value = decl.name;
    vl.value = decl.value;
    const fitName = () => { nm.size = Math.max(5, nm.value.length + 1); };
    fitName();
    nm.addEventListener("input", fitName);
    li.append(cb, nm, el("span", {class: "colon", text: ":"}), vl);
    // 토큰 값과 직접 쓴 값을 구분해 보인다.
    const markToken = () => vl.toggleAttribute("data-token", /var\(\s*--/.test(vl.value));
    markToken();
    vl.addEventListener("input", markToken);
    if (!decl.name.startsWith("--"))
      li.append(tokenPickerButton({
        name: nm,
        value: vl,
        tokens: () => S.tokens?.list?.length ? S.tokens.list : null,
        pick(text) {
          vl.value = text;
          markToken();
          beginEditing();
          live();
          commitEditing();
          setTimeout(renderPanel, 0);
        }
      }));

    const colors = colorSwatches({
      key: keyBase,
      name: nm,
      value: vl,
      changed() {
        beginEditing();
        live();
      },
      cancel: () => cancelEditing()
    });
    const extra = el("div", {class: "extra"}, decl.disabled ? null : colors.chips);
    if (extraText) extra.append(el("span", {text: extraText}));
    for (const v of varRefs(decl.value)) {
      const val = view.win.getComputedStyle(view.doc.documentElement).getPropertyValue(v).trim();
      extra.append(el("span", {text: `${v} = ${val || "(없음)"} · ${countVarUses(S.styles, v)}곳`}));
    }
    if (cs && !decl.disabled && !over && decl.name && !decl.name.startsWith("--") &&
        /var\(|calc\(|%|em\b|rem\b|vw|vh|clamp\(|min\(|max\(/.test(decl.value)) {
      const comp = cs.getPropertyValue(decl.name).trim();
      if (comp)
        extra.append(el("span", {
          class: "clip",
          "data-tip": `계산값\n${comp.length > 600 ? comp.slice(0, 600) + "…" : comp}`,
          text: `계산값 ${comp}`
        }));
    }
    if (cs && /color|background/.test(decl.name) && !decl.disabled && !colors.chips.childElementCount) {
      const comp = decl.name.startsWith("--") ?
          "" :
          cs.getPropertyValue(decl.name.replace(/^background$/, "background-color")).trim();
      if (comp && /^rgb|^#|^hsl|^oklch|^color/.test(comp)) {
        const sw = el("span", {class: "sw"});
        sw.style.background = comp;
        extra.prepend(el("span", {}, sw, comp));
      }
    }
    li.append(extra, colors.panel);

    // 편집 세션: 줄 안에서 포커스가 머무는 동안 하나의 변경으로 친다.
    const compute = (pre) => {
      const next = pre.slice();
      const rule = parseCss(pre[bi]).rules[ri];
      if (!rule) return next;
      const name = nm.value.trim(), value = vl.value.trim();
      if (di < 0) {
        if (name && value) next[bi] = insertDecl(pre[bi], rule, name, value);
        return next;
      }
      const d = rule.decls[di];
      if (!d) return next;
      if (!name) return next;  // 이름을 비우면 저장(포커스 해제) 때 지운다
      next[bi] = setDecl(pre[bi], d, name, value, d.disabled);
      return next;
    };
    const beginEditing = () => {
      if (S.editing && S.editing.row !== li) commitEditing();
      if (S.editing) return;
      const session = {row: li, pre: S.styles.slice()};
      S.editing = session;
      session.finish = (cancel) => {
        if (!cancel) colors.remember();
        const pre = session.pre;
        let next;
        if (cancel)
          next = pre;
        else if (di >= 0 && !nm.value.trim()) {
          const d = parseCss(pre[bi]).rules[ri]?.decls[di];
          next = pre.slice();
          if (d) next[bi] = setDecl(pre[bi], d, "", "");
        } else
          next = compute(pre);
        return {
          pre,
          next,
          entry: {
            selector: parseCss(pre[bi]).rules[ri]?.selector,
            property: nm.value.trim() || decl.name,
            from: di < 0 ? null : decl.value,
            to: !nm.value.trim() ? null : vl.value.trim(),
            kind: di < 0         ? "add" :
                !nm.value.trim() ? "remove" :
                                   "set"
          }
        };
      };
    };
    const cancelEditing = () => {
      if (S.editing?.row !== li) return;
      commitEditing(true);
      nm.value = decl.name;
      vl.value = decl.value;
      colors.reset();
    };
    li.addEventListener("focusin", (e) => {
      if (e.target !== cb) beginEditing();
    });
    li.addEventListener("focusout", (e) => {
      if (S.editing?.row === li && !li.contains(e.relatedTarget)) {
        commitEditing();
        setTimeout(renderPanel, 0);
      }
    });
    const live = () => {
      if (S.editing?.row !== li) return;
      S.styles = compute(S.editing.pre);
      applyStyles();
      updateState();
    };
    for (const input of [nm, vl])
      input.addEventListener("input", () => {
        live();
        colors.sync();
      });
    for (const inp of [nm, vl])
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (inp === nm && di < 0)
            vl.focus();
          else
            inp.blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          cancelEditing();
          inp.blur();
        } else if (inp === vl && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          e.preventDefault();
          const step = (e.shiftKey ? 10 : e.altKey ? 0.1 : 1) * (e.key === "ArrowUp" ? 1 : -1);
          const r = nudge(vl.value, vl.selectionStart ?? vl.value.length, step);
          vl.value = r.value;
          vl.setSelectionRange(r.caret, r.caret);
          live();
          colors.sync();
        }
      });
    // ImGui DragInt·DragFloat처럼: 값 칸을 좌우로 끌면 누른 자리의 숫자가 바뀐다(Shift ×10, Alt ×0.1).
    // 끌지 않고 떼면 그 자리에 커서를 두고 글자 입력. 끈 변경은 되돌리기 한 칸.
    const HAS_NUM = /-?\d*\.?\d+/;
    const syncScrubCursor = () =>
        vl.classList.toggle("is-scrub", document.activeElement !== vl && HAS_NUM.test(vl.value));
    syncScrubCursor();
    vl.addEventListener("focus", syncScrubCursor);
    vl.addEventListener("blur", syncScrubCursor);
    const scrubEnd = scrub => {
      document.body.classList.remove("scrubbing");
      if (scrub.moved)
        vl.blur();  // 끈 만큼을 한 번에 확정
      else {
        vl.focus({preventScroll: true});
        vl.setSelectionRange(scrub.idx, scrub.idx);
      }  // 클릭 = 그 자리에서 입력
    };
    pointerDrag(vl, {
      start(e) {
        if (document.activeElement === vl || !HAS_NUM.test(vl.value)) return null;  // 이미 입력 중이면 보통 칸처럼
        e.preventDefault();
        return {idx: charIndexAt(vl, e.clientX), base: vl.value, sx: e.clientX, moved: false};
      },
      move(ev, scrub) {
        const dx = ev.clientX - scrub.sx;
        if (!scrub.moved) {
          if (Math.abs(dx) < 3) return;
          scrub.moved = true;
          vl.focus({preventScroll: true});
          document.body.classList.add("scrubbing");
        }
        const unit = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1;
        const r = nudge(
            scrub.base, scrub.idx,
            Math.round(dx / 3) * unit);  // 3px마다 한 칸, 처음 값에서 다시 계산해 오차가 쌓이지 않게
        if (vl.value !== r.value) {
          vl.value = r.value;
          live();
          colors.sync();
        }
      },
      end: (_, scrub) => scrubEnd(scrub),
      cancel: scrubEnd
    });
    cb.addEventListener("change", () => {
      if (S.editing) commitEditing();
      const rule = parseCss(S.styles[bi]).rules[ri];
      const d = rule?.decls[di];
      if (!d) return;
      record();
      const next = S.styles.slice();
      next[bi] = setDecl(S.styles[bi], d, d.name, d.value, !cb.checked);
      S.styles = next;
      S.log.push({
        at: nowLocal(),
        kind: cb.checked ? "enable" : "disable",
        selector: rule.selector,
        property: d.name,
        value: d.value
      });
      afterChange();
    });
    return li;
  }

  function commitEditing(cancel = false) {
    const ed = S.editing;
    if (!ed) return;
    S.editing = null;
    const {pre, next, entry} = ed.finish(cancel);
    const changed = next.some((t, i) => t !== pre[i]);
    S.styles = changed ? next : pre;
    if (changed) {
      record(pre);
      S.log.push({at: nowLocal(), ...entry});
    }
    afterChange({panel: false});
    renderBlocks();
  }

  // ---------- CSS 전체 ----------

  let wrapSource = false;
  function renderBlocks() {
    const root = $("blocks");
    if (root.contains(document.activeElement)) return;
    root.replaceChildren();
    if (!S.styles.length)
      root.append(el("p", {class: "pane-empty", text: "이 문서에는 편집할 <style> 블록이 없어요."}));
    S.styles.forEach((text, i) => {
      const ta = el("textarea", {
        id: `css-${i}`,
        class: "ui-input",
        spellcheck: "false",
        autocomplete: "off",
        wrap: wrapSource ? "soft" : "off",
        readonly: !S.editable
      });
      ta.value = text;
      ta.rows = Math.min(24, Math.max(5, text.split("\n").length));
      const wrap = el("button", {
        type: "button",
        class: "source-wrap ui-control ui-quiet",
        "aria-pressed": String(wrapSource),
        text: "줄바꿈",
        onclick: () => {
          wrapSource = !wrapSource;
          root.querySelectorAll("textarea").forEach(field => field.wrap = wrapSource ? "soft" : "off");
          root.querySelectorAll(".source-wrap")
              .forEach(control => control.setAttribute("aria-pressed", String(wrapSource)));
        }
      });
      ta.addEventListener("focus", () => {
        if (S.editing) commitEditing();
        ta._pre = S.styles.slice();
      });
      ta.addEventListener("input", () => {
        const next = S.styles.slice();
        next[i] = ta.value;
        S.styles = next;
        scheduleDraft();
        applyStyles();
        updateState();
      });
      ta.addEventListener("blur", () => {
        const pre = ta._pre || S.styles;
        if (pre[i] !== S.styles[i]) {
          record(pre);
          S.log.push({at: nowLocal(), kind: "css-text", block: i});
        }
        updateState();
        scheduleDraft();
        renderPanel();
      });
      let leaveOnTab = false;
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          leaveOnTab = true;
          return;
        }
        if (leaveOnTab) {
          leaveOnTab = false;
          if (e.key === "Tab") return;
        }
        if (!ta.readOnly && e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          const s = ta.selectionStart, en = ta.selectionEnd;
          ta.setRangeText("  ", s, en, "end");
          ta.dispatchEvent(new Event("input"));
        }
      });
      root.append(el("div", {class: "block"}, el("div", {class: "source-head"}, el("label", { for: `css-${i}`, text: S.styles.length > 1 ? `<style> ${i + 1}` : "CSS 원문"
                                                 }), wrap), ta));
    });
  }

  /** 고른 요소에 속성 값 하나를 적는다(토큰 탭 칩). 인스턴스 안·편집 불가면 알리고 false */
  function applyStyleValue(name, value) {
    const target = S.selected?.isConnected ? S.selected : null;
    if (!target || !S.editable) return false;
    const model = S.selPath ? modelAt(S.selPath) : null;
    if (model?.closest?.("[data-webd-component]")) {
      flash("인스턴스 모양은 마스터에서 고쳐요.");
      return false;
    }
    return layout.write(target, [[name, value]], "token-apply");
  }

  return {renderPanel, commitEditing, renderBlocks, matchedRules, applyStyleValue};
}
