// style-sections.mjs — 스타일 탭의 시각 섹션(배치·간격·크기·위치·글자·배경·테두리·효과·직접 CSS).
// 값은 레이아웃 구역과 같은 규칙(그 요소 전용 규칙, 없으면 정한 규칙)에 적고, 바꾸기 한 번이 되돌리기 한 칸이다.
// 줄 앞 점은 값의 출처(이 요소·함께 쓰는 규칙·@media·물려받음)를 보이고, 누르면 그 선언을 지운다.
// 값이 토큰 하나면 칩으로 보이고 칩에서 토큰을 바꾸거나 연결을 끊는다. 값 칸에서 "="를 누르면 토큰 메뉴가 열린다.
// 위에는 값을 적을 규칙과 쓰는 곳 수를 보이는 선택자 줄, 인스턴스 안이면 인스턴스 머리 줄을 둔다.
import {selectInput} from "/kit/form-fields.mjs";
import {colorPicker} from "/kit/color-picker.mjs";
import {icon} from "/kit/icons.mjs";
import {readStored, writeStored} from "/kit/storage.mjs";
import {openMenu, openStudioPopup, studioElement as el, studioIconButton} from "/kit/studio-ui.mjs";
import {tokenTypesFor} from "/tools/tokens/scope.mjs";
import {INSTANCE_ATTR, instanceOverrides, resetInstance, variantAttr} from "./components.mjs";
import {nudge} from "./css-model.mjs";
import {readColor, writeColor} from "./css-color.mjs";
import {OPEN_BY_DEFAULT, SECTIONS, isColorProperty, sourceOf, tokenLabel, tokenOf} from "./style-props.mjs";
import {openTokenMenu, tokenCandidates} from "./token-picker.mjs";

const OPEN_KEY = "webd-studio-style-sections";
const IMPORTANT = /\s*!important\s*$/i;
const SIDES = ["top", "right", "bottom", "left"];

/**
 * @param {object} view S, layout(write·decide·target·clear), flash, label, win, doc, masters(), openFile(file),
 *   mutate, modelAt, setPreviewState(key)
 */
export function createStyleSections(view) {
  const {S, layout, flash} = view;
  const open = new Set(readStored(OPEN_KEY, OPEN_BY_DEFAULT, {check: Array.isArray}));
  const tokens = () => S.tokens?.list ?? null;
  let quietUntil = 0;

  function remember(id, isOpen) {
    if (isOpen)
      open.add(id);
    else
      open.delete(id);
    writeStored(OPEN_KEY, [...open]);
  }

  /** 접히는 섹션. 열림 상태는 기억한다. */
  function section({id, title, icon: glyph}, ...body) {
    const box =
        el("details", {class: "sp-section", "data-section": id, open: open.has(id) || null},
           el("summary", {class: "sp-head"}, icon(glyph), el("span", {text: title})), ...body);
    box.addEventListener("toggle", () => remember(id, box.open));
    return box;
  }

  /** 값 적기. 이어지는 변경(화살표·색 고르기)은 0.8초 안이면 되돌리기 한 칸으로 묶는다. */
  function setter(node, name, kind = "style-prop") {
    return (text, {join = false} = {}) => {
      const quiet = join && Date.now() < quietUntil;
      quietUntil = join ? Date.now() + 800 : 0;
      return layout.write(node, [[name, text]], kind, {quiet});
    };
  }

  const resolvedOf = (name, property, cs) => {
    const project = tokens()?.find(token => token.name === name);
    if (project?.css && !/var\(/.test(project.css)) return project.css;
    return cs.getPropertyValue(property).trim();
  };

  // ---------- 값 칸 ----------

  function tokenButton(property, set) {
    if (!tokenTypesFor(property).length) return null;
    const none = !tokenCandidates(property, tokens).length;
    const button = studioIconButton(
        icon("token"), none ? "이 속성에 맞는 토큰이 없어요" : "토큰 고르기",
        () => openTokenMenu({property, anchor: button, tokens, pick: set}),
        {class: "ui-icon-quiet ui-icon-compact sp-token-pick", disabled: none ? "" : null});
    return button;
  }

  function colorButton(property, computed, written, set) {
    const button = el("button", {
      type: "button",
      class: "sp-swatch",
      style: `--sp-color:${computed}`,
      "aria-label": "색 고르기",
      "data-tip": computed
    });
    button.addEventListener("click", () => {
      const now = readColor(computed);
      const picker = colorPicker({
        label: "색",
        value: now?.rgb ?? [0, 0, 0],
        alpha: now?.alpha ?? 1,
        change(rgb, alpha) {
          const base = written && !tokenOf(written) && readColor(written) ? written : "#000000";
          set(writeColor(base, rgb, alpha ?? 1), {join: true});
        }
      });
      openStudioPopup(
          el("div", {class: "sp-popup", role: "dialog", "aria-label": "색 고르기"}, picker.element),
          {anchor: button, onClose: () => { quietUntil = 0; }});
    });
    return button;
  }

  /** 글자 값 칸. 토큰 하나면 칩, 아니면 입력. */
  function textField(node, prop, decided, cs, set) {
    const written = decided && !decided.shorthand ? decided.decl.value.replace(IMPORTANT, "") : "";
    const computed = cs.getPropertyValue(prop.name).trim();
    const id = "sp-" + prop.name;
    const token = tokenOf(written);
    const parts = [];
    if (isColorProperty(prop.name)) parts.push(colorButton(prop.name, computed, written, set));
    if (token) {
      const resolved = resolvedOf(token, prop.name, cs);
      parts.push(
          el("span", {class: "sp-chip", "data-tip": `${token}\n${resolved}`}, el("button", {
               type: "button",
               id,
               class: "sp-chip-name",
               "data-key": id,
               text: tokenLabel(token, tokens() ?? []),
               onclick: event => openTokenMenu({property: prop.name, anchor: event.currentTarget, tokens, pick: set})
             }),
             studioIconButton(
                 icon("clear"), "토큰 연결 끊기", () => set(resolved), {class: "ui-icon-quiet ui-icon-compact"})));
      return {control: el("div", {class: "sp-value"}, ...parts), id};
    }
    const input = el("input", {
      id,
      class: "ui-input sp-input",
      value: written,
      placeholder: computed,
      spellcheck: "false",
      autocomplete: "off",
      "data-key": id
    });
    input.addEventListener("change", () => {
      const text = input.value.trim();
      if (text === written) return;
      if (!text) return void layout.clear(node, prop.name);
      if (!CSS.supports(prop.name, text)) {
        input.value = written;
        return flash(`${prop.label} 값을 확인하세요.`);
      }
      set(text);
    });
    input.addEventListener("keydown", event => {
      const whole = input.selectionStart === 0 && input.selectionEnd === input.value.length;
      if (event.key === "=" && (whole || !input.value)) {
        if (openTokenMenu({property: prop.name, anchor: input, tokens, pick: set})) event.preventDefault();
      } else if (event.key === "Enter") {
        input.blur();
      } else if (event.key === "Escape") {
        input.value = written;
        input.blur();
      } else if ((event.key === "ArrowUp" || event.key === "ArrowDown") && /\d/.test(input.value || computed)) {
        event.preventDefault();
        const step = (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : event.altKey ? 0.1 : 1);
        const next = nudge(input.value || computed, input.selectionStart ?? 0, step).value;
        if (CSS.supports(prop.name, next)) set(next, {join: true});
      }
    });
    parts.push(input);
    return {control: el("div", {class: "sp-value"}, ...parts), id};
  }

  function selectField(node, prop, decided, cs, set) {
    const written = decided && !decided.shorthand ? decided.decl.value.replace(IMPORTANT, "") : "";
    const now = written || cs.getPropertyValue(prop.name).trim();
    const choices = prop.choices.slice();
    if (now && !choices.some(([value]) => value === now)) choices.push([now, now]);
    const id = "sp-" + prop.name;
    const select = selectInput(choices, now, value => set(value), {id, "data-key": id, class: "ui-select sp-select"});
    return {control: el("div", {class: "sp-value"}, select), id};
  }

  function dot(node, prop, decided, cs, parentCs) {
    const inheritedSame =
        Boolean(parentCs) && parentCs.getPropertyValue(prop.name).trim() === cs.getPropertyValue(prop.name).trim();
    const source = sourceOf(decided, {name: prop.name, inheritedSame});
    if (source.kind === "none") return el("span", {class: "sp-dot", "aria-hidden": "true"});
    if (source.kind === "inherited" || source.fixed)
      return el("span", {class: "sp-dot", "data-src": source.kind, tabindex: "0", "data-tip": source.tip});
    return el("button", {
      type: "button",
      class: "sp-dot",
      "data-src": source.kind,
      "data-tip": source.tip,
      "aria-label": `${prop.label} 값 지우기`,
      onclick: () => layout.clear(node, prop.name)
    });
  }

  function propRow(node, prop, cs, parentCs) {
    const decided = layout.decide(node, prop.name);
    const set = setter(node, prop.name);
    const {control, id} =
        prop.kind === "select" ? selectField(node, prop, decided, cs, set) : textField(node, prop, decided, cs, set);
    return el(
        "div", {class: "sp-row", "data-prop": prop.name}, dot(node, prop, decided, cs, parentCs),
        el("label", {class: "sp-label", for: id, text: prop.label}), control,
        prop.kind === "select" ? el("span") : tokenButton(prop.name, set) ?? el("span"));
  }

  // ---------- 간격 상자 ----------

  function boxInput(node, name, cs) {
      const decided = layout.decide(node, name);
      const written = decided && !decided.shorthand ? decided.decl.value.replace(IMPORTANT, "") : "";
      const computed = cs.getPropertyValue(name).trim();
      const token = tokenOf(written);
      const set = setter(node, name);
      const shown = parseFloat(computed);
      const input = el("input", {
        class: "bm-in" +
            (token       ? " is-token" :
                 decided ? (decided.own ? " is-own" : " is-shared") :
                           ""),
        value: Number.isFinite(shown) ? String(Math.round(shown * 10) / 10) : computed,
        "aria-label": name,
        "data-key": "bm-" + name,
        "data-tip": token ? `${name}\n${tokenLabel(token, tokens() ?? [])}` :
            written ? `${name}: ${written}` :
                      name,
        spellcheck: "false",
        autocomplete: "off"
      });
      input.addEventListener("focus", () => {
        if (written && !token) input.value = written;
        input.select();
      });
      input.addEventListener("change", () => {
        let text = input.value.trim();
        if (!text) return void layout.clear(node, name);
        if (/^-?\d*\.?\d+$/.test(text)) text += "px";
        if (!CSS.supports(name, text)) return flash(`${name} 값을 확인하세요.`);
        set(text);
      });
      input.addEventListener("keydown", event => {
        if (event.key === "=") {
          if (openTokenMenu({property: name, anchor: input, tokens, pick: set})) event.preventDefault();
        } else if (event.key === "Enter")
          input.blur();
        else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const step = (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1);
          const base = written && !token ? written : computed;
          const next = nudge(base, 0, step).value;
          if (CSS.supports(name, next)) set(next, {join: true});
        }
      });
      return input;
  }

  function spacingBox(node, cs) {
      const sides = (prefix, editable) =>
          SIDES.map(side => editable ? boxInput(node, `${prefix}-${side}`, cs) : el("span", {
                      class: "bm-in is-fixed",
                      text: String(Math.round(parseFloat(cs.getPropertyValue(`border-${side}-width`)) * 10) / 10 || "–")
                    }));
      const place = (items) => items.map((item, i) => {
        item.classList.add("v", SIDES[i][0]);
        return item;
      });
      // 내용 상자 크기: 테두리 상자에서 테두리·안쪽 여백을 뺀다
      const rect = node.getBoundingClientRect();
      const less = axis => (axis === "x" ? ["left", "right"] : ["top", "bottom"])
                               .reduce(
                                   (sum, side) => sum + parseFloat(cs.getPropertyValue(`border-${side}-width`)) +
                                       parseFloat(cs.getPropertyValue(`padding-${side}`)),
                                   0);
      const round = n => Math.round(n * 10) / 10;
      const content = `${round(rect.width - less("x"))} × ${round(rect.height - less("y"))}`;
      return el(
          "div", {class: "boxmodel sp-box", role: "group", "aria-label": "바깥 여백·테두리·안쪽 여백"},
          el("div", {class: "bm bm-m"}, el("span", {class: "lbl", text: "margin"}), ...place(sides("margin", true)),
             el("div", {class: "bm bm-b"}, el("span", {class: "lbl", text: "border"}), ...place(sides("border", false)),
                el("div", {class: "bm bm-p"}, el("span", {class: "lbl", text: "padding"}),
                   ...place(sides("padding", true)), el("div", {class: "bm-c", text: content})))));
  }

  // ---------- 선택자 줄·인스턴스 머리 줄 ----------

  function selectorRow(node) {
      const target = layout.target(node);
      const parts = [];
      if (target) {
        parts.push(el("code", {class: "sp-selector", text: target.selector, "data-tip": "새 값을 적을 규칙"}));
        parts.push(el("span", {
          class: "ui-badge sp-uses",
          text: target.count ? `쓰는 곳 ${target.count}` : "새 규칙",
          "data-tip": target.count > 1 ? `값을 바꾸면 ${target.count}곳이 함께 바뀌어요.` :
              target.count ? "이 요소만 쓰는 규칙이에요." :
                             "값을 처음 바꿀 때 이 선택자로 규칙을 만들어요."
        }));
      } else
        parts.push(el("span", {class: "sp-selector is-none", text: "클래스나 id가 없어 값을 적을 규칙이 없어요"}));
      const states = S.states ?? [];
      if (states.length)
        parts.push(selectInput(
            [["normal", "기본"], ...states.map(state => [state.key, state.label])], S.stateKey ?? "normal",
            key => view.setPreviewState(key), {"aria-label": "미리 볼 상태", class: "ui-select sp-state"}));
      return el("div", {class: "sp-target"}, ...parts);
  }

  function instanceHead(model) {
      const node = model?.closest?.(`[${INSTANCE_ATTR}]`);
      if (!node) return null;
      const name = node.getAttribute(INSTANCE_ATTR);
      const master = view.masters().get(name);
      const clean = () => {
        const copy = node.cloneNode(true);
        for (const item of [copy, ...copy.querySelectorAll("[" + S.originAttr + "]")])
          item.removeAttribute(S.originAttr);
        return copy.outerHTML;
      };
      const overrides = master ? instanceOverrides(master, clean()) : [];
      const replace = keepText => view.mutate("component-reset", () => {
        if (!node.isConnected) return false;
        const tpl = S.model.createElement("template");
        tpl.innerHTML = resetInstance(master, clean(), {keepText});
        const next = tpl.content.firstElementChild;
        node.replaceWith(next);
        return {select: next};
      }, {label: name});
      const variants =
          (master?.variants ?? [])
              .map(
                  ({axis, values}) => selectInput(
                      values.map(value => [value, value]), node.getAttribute(variantAttr(axis)) ?? values[0],
                      value => view.mutate("component-variant", () => {
                        node.setAttribute(variantAttr(axis), value);
                        return {select: view.modelAt(S.selPath) ?? node};
                      }), {"aria-label": axis, "data-tip": axis, class: "ui-select sp-variant"}));
      const reset = overrides.length ? studioIconButton(
                                           icon("reset"), "덮어쓴 것 되돌리기",
                                           event => openMenu(
                                               [
                                                 {label: "속성만 되돌리기(글자 유지)", run: () => replace(true)},
                                                 {label: "전부 되돌리기", run: () => replace(false)}
                                               ],
                                               {anchor: event.currentTarget}),
                                           {class: "ui-icon-quiet"}) :
                                       null;
      const detach = studioIconButton(icon("clear"), "인스턴스 해제", () => view.mutate("component-detach", () => {
        if (!node.isConnected) return false;
        node.removeAttribute(INSTANCE_ATTR);
        return {select: view.modelAt(S.selPath) ?? node};
      }), {class: "ui-icon-quiet"});
      const badge = overrides.length ? el("span", {
        class: "ui-badge sp-overrides",
        text: `덮어씀 ${overrides.length}`,
        "data-tip":
            overrides.map(
                         o => `${
                             o.kind === "slot"      ? "글자" :
                                 o.kind === "class" ? "클래스" :
                                                      "속성"} ${o.name}`)
                .join("\n")
      }) :
                                       null;
      const open = master ?
          studioIconButton(
              icon("external"), "마스터 열기", () => view.openFile(master.file), {class: "ui-icon-quiet"}) :
          null;
      // 첫 줄: 이름과 동작, 둘째 줄: 변형과 덮어쓴 수
      return el(
          "div", {class: "sp-instance"},
          el("div", {class: "sp-instance-top"}, icon("instance"),
             el("span",
                {class: "sp-instance-name", text: name, "data-tip": master ? master.path : "마스터를 찾지 못했어요"}),
             reset, open, detach),
          variants.length || badge ? el("div", {class: "sp-instance-vars"}, ...variants, badge) : null);
  }

  /**
   * 섹션들을 그린다.
   * @param {Element} node 고른 요소(미리보기) @param {CSSStyleDeclaration} cs @param {object} parts 이미 만든 조각
   *   layout: 배치 섹션 안 요소들, css: 직접 CSS 섹션 안 요소들
   */
  function render(node, cs, {layout: layoutBody = [], css = []} = {}) {
      const parentCs = node.parentElement ? view.win.getComputedStyle(node.parentElement) : null;
      const out = [];
      const model = S.selPath ? view.modelAt(S.selPath) : null;
      const inInstance = Boolean(model?.closest?.(`[${INSTANCE_ATTR}]`));
      const head = instanceHead(model);
      if (head) out.push(head);
      if (inInstance) {
        out.push(el("p", {class: "sp-note", text: "인스턴스 모양은 마스터에서 고쳐요."}));
        out.push(section(SECTIONS.find(s => s.id === "css"), ...css));
        return out;
      }
      out.push(selectorRow(node));
      for (const def of SECTIONS) {
        if (def.id === "layout") {
          if (layoutBody.length) out.push(section(def, ...layoutBody));
        } else if (def.id === "css")
          out.push(section(def, ...css));
        else if (def.id === "spacing")
          out.push(section(def, spacingBox(node, cs)));
        else {
          const positioned = cs.position !== "static";
          const rows =
              def.props.filter(prop => !prop.positioned || positioned).map(prop => propRow(node, prop, cs, parentCs));
          out.push(section(def, ...rows));
        }
      }
      return out;
  }

  return {render};
  }
