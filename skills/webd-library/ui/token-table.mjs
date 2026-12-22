// token-table.mjs — 라이브러리 토큰 관리 화면(편집기 작업 영역 전체). 왼쪽은 타입 묶음, 오른쪽은 표(행: 토큰, 칸: 모드).
// 별칭 값은 칩으로 보이고 누르면 고친다. 고치면 바로 토큰 파일에 쓰고 서버가 SSE로 알려 열린 WebD 문서 미리보기가
// 모두 바뀐다. 계산은 서버(features/tokens/token-edit.mjs)가 한다.
import {confirmDialog, alertDialog, openDialog, toast} from "/kit/feedback.mjs";
import {field, selectInput, searchField} from "/kit/form-fields.mjs";
import {icon} from "/kit/icons.mjs";
import {emptyState, studioElement as el, studioIconButton} from "/kit/studio-ui.mjs";

export const GROUPS = [
  ["color", "색"], ["dimension", "크기"], ["fontFamily", "글꼴"], ["fontWeight", "글꼴 굵기"], ["number", "숫자"],
  ["shadow", "그림자"], ["duration", "시간"], ["cubicBezier", "곡선"]
];
const MODE_NAMES = {
  light: "라이트",
  dark: "다크"
};
export const modeName = mode => MODE_NAMES[mode] ?? mode;

/** #rrggbb(aa) 두 색의 WCAG 대비. 읽지 못하면 null */
export function contrast(a, b) {
  const lum = hex => {
    if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex ?? "")) return null;
    const [r, g, bl] = [1, 3, 5].map(i => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)];
  if (x === null || y === null) return null;
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * @param {{root: HTMLElement, api: (path: string, opt?: object) => Promise<Response>, close: () => void}} context
 *   root: 관리 화면 자리(처음엔 비어 있다), close: 닫기 버튼·Esc
 * @returns {{render: () => Promise<void>, refresh: () => Promise<void>, focus: () => void}}
 */
export function createTokenTable({root, api, close}) {
  let table = null, query = "", background = null, pending = null, only = null;
  // 머리 줄(검색·배경·추가·닫기)은 두고 아래만 다시 그린다. 검색 중 포커스를 잃지 않게.
  const search = searchField("토큰 찾기");
  search.input.addEventListener("input", () => {
    query = search.input.value.trim().toLowerCase();
    draw();
  });
  const bgSlot = el("span", {class: "tk-bg"});
  const head =
      el("header", {class: "tv-head"}, el("h2", {class: "tv-title"}, icon("token"), el("span", {text: "토큰"})),
         search.root, bgSlot, studioIconButton(icon("plus"), "토큰 추가", () => addToken(), {class: "ui-icon-quiet"}),
         studioIconButton(icon("clear"), "닫기 (Esc)", close, {class: "ui-icon-quiet tv-close"}));
  const side = el("nav", {class: "tv-side", "aria-label": "토큰 묶음"});
  const body = el("div", {class: "tv-body"});
  root.replaceChildren(head, el("div", {class: "tv-main"}, side, body));
  root.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.defaultPrevented && !event.target.matches("input")) close();
  });
  const tools = head;

  async function call(path, body) {
    const r = await api(path, body === undefined ? {} : {method: "POST", body: JSON.stringify(body)});
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || `요청 실패(${r.status})`), {status: r.status, data});
    return data;
  }
  async function load() {
    try {
      table = await call("/token-table");
    } catch (error) {
      table = error.status === 404 ? {outside: true} : {error: error.message};
    }
  }
  async function edit(body) {
    try {
      const result = await call("/token-edit", {...body, stamp: table.stamp});
      table.stamp = result.stamp ?? table.stamp;
      await refresh();
      return result;
    } catch (error) {
      if (error.data?.stale) toast(error.message, {action: {label: "다시 읽기", run: refresh}});
      throw error;
    }
  }

  async function refresh() {
    // 숨긴 패널은 다음에 열 때 읽는다(표는 프로젝트 문서를 모두 읽어 만든다).
    if (root.hidden) {
      table = null;
      return;
    }
    await load();
    draw();
  }
  async function render() {
    if (!table) await load();
    draw();
  }

  function draw() {
    // 입력 중이면 포커스가 나간 뒤 다시 그린다(입력하던 글을 잃지 않게).
    const active = body.contains(document.activeElement) && document.activeElement.matches("input");
    if (active) {
      if (!pending) {
        pending = () => {
          pending = null;
          draw();
        };
        document.activeElement.addEventListener("blur", () => queueMicrotask(() => pending?.()), {once: true});
      }
      return;
    }
    for (const node of [bgSlot, search.root])
      node.hidden = !table?.files?.length;
    body.replaceChildren(...content());
    side.replaceChildren(...sideItems());
  }

  function content() {
    if (!table) return [];
    if (table.outside) return [emptyState(icon("token"), "라이브러리 안 문서에서 토큰을 고칠 수 있어요.")];
    if (table.error) return [emptyState(icon("warn"), table.error)];
    if (!table.files.length)
      return [emptyState(
          icon("token"), "라이브러리 토큰이 없어요.",
          {actions: [el("button", {type: "button", class: "ui-primary", onclick: startTokens}, "시작 토큰 만들기")]})];
    const colors = table.rows.filter(row => row.type === "color");
    if (!background || !colors.some(row => row.path === background))
      background = (colors.find(row => row.path === "color.bg") ?? colors[0])?.path ?? null;
    bgSlot.replaceChildren(
        ...(colors.length ? [selectInput(colors.map(row => [row.path, row.path]), background, value => {
          background = value;
          draw();
        }, {"aria-label": "대비를 잴 배경", "data-tip": "대비를 잴 배경"})] : []));
    const lists =
        GROUPS.filter(([type]) => !only || only === type).map(([type, label]) => group(type, label)).filter(Boolean);
    if (!lists.length) lists.push(emptyState(icon("search"), "찾는 토큰이 없어요."));
    const datalists = GROUPS.map(
        ([type]) =>
            el("datalist", {id: "tk-alias-" + type},
               ...table.rows.filter(row => row.type === type).map(row => el("option", {value: `{${row.path}}`}))));
    const problems = table.problems.filter(problem => !problem.path);
    return [
      ...problems.map(
          problem => el("p", {class: "tk-problem", role: "alert"}, `${problem.source}: ${problem.message}`)),
      ...lists, ...datalists
    ];
  }

  const matches = row => !query || row.path.toLowerCase().includes(query) || row.name.includes(query);

  function sideItems() {
    if (!table?.rows?.length) return [];
    const item = (type, label, count) =>
        el("button", {
          type: "button",
          class: "tv-side-item",
          "aria-pressed": String(only === type),
          onclick: () => {
            only = type;
            draw();
          }
        },
           el("span", {text: label}), el("span", {class: "ui-badge", text: String(count)}));
    return [
      item(null, "전체", table.rows.filter(matches).length),
      ...GROUPS
          .map(([type, label]) => [type, label, table.rows.filter(row => row.type === type && matches(row)).length])
          .filter(([, , count]) => count)
          .map(([type, label, count]) => item(type, label, count))
    ];
  }

  function group(type, label) {
    const rows = table.rows.filter(row => row.type === type && matches(row));
    if (!rows.length) return null;
    const columns =
        `minmax(10em, 1.2fr) repeat(${table.modes.length}, minmax(12em, 1fr)) 4.5em var(--size-row) var(--size-row)`;
    const head =
        el("div", {class: "tv-row tv-head-row", role: "row", style: `grid-template-columns:${columns}`},
           el("span", {role: "columnheader", text: "이름"}),
           ...table.modes.map(mode => el("span", {role: "columnheader", text: modeName(mode)})),
           el("span", {role: "columnheader", text: "쓰는 곳"}), el("span"), el("span"));
    return el(
        "section", {class: "tv-group", "aria-label": label}, el("h3", {class: "tv-group-title", text: label}),
        el("div", {class: "tv-grid", role: "table", "aria-label": label}, head,
           ...rows.map(row => tokenRow(row, columns))));
  }

  function valueCell(row, mode) {
    const value = row.values[mode];
    if (!value) return el("span", {class: "tk-cell tk-missing", role: "cell"}, "-");
    const bgRow = table.rows.find(r => r.path === background);
    const input = el("input", {
      class: "ui-input tk-input",
      value: value.text,
      list: "tk-alias-" + row.type,
      spellcheck: "false",
      "aria-label": `${row.name} ${modeName(mode)}`,
      "data-key": row.path + "|" + mode,
      "aria-invalid": value.problems.length ? "true" : null,
    });
    input.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing) input.blur();
      if (event.key === "Escape") {
        event.preventDefault();
        input.value = value.text;
        input.blur();
      }
    });
    input.addEventListener("change", async () => {
      const text = input.value.trim();
      if (text === value.text) return;
      try {
        await edit({action: "set", path: row.path, mode, text});
      } catch (error) {
        toast(error.message);
        input.value = value.text;
      }
    });
    const parts = [];
    if (row.type === "color")
      parts.push(el("span", {class: "tk-swatch", style: `--tk-color:${value.css ?? "transparent"}`}));
    // 별칭({color.brand})은 칩으로 보이고 누르면 입력으로 바뀐다
    const alias = /^\{([^{}]+)\}$/.exec(value.text);
    if (alias) {
      const chip = el("button", {
        type: "button",
        class: "tv-alias",
        "data-key": row.path + "|" + mode,
        "aria-label": `${row.name} ${modeName(mode)}: ${alias[1]} 별칭, 눌러서 고치기`,
        "data-tip": value.css ?? "",
        text: alias[1],
        onclick: () => {
          chip.replaceWith(input);
          input.focus();
          input.select();
        }
      });
      parts.push(chip);
    } else
      parts.push(input);
    const ratio = row.type === "color" && bgRow && bgRow !== row ? contrast(value.css, bgRow.values[mode]?.css) : null;
    // 색 행은 대비 자리를 늘 두어 모드 칸의 입력 너비를 맞춘다.
    if (row.type === "color")
      parts.push(
          el("span", {
            class: "tk-contrast",
            "data-low": ratio !== null && ratio < 4.5 ? "" : null,
            "data-tip": ratio === null ? null : `${bgRow.name}와 대비 ${ratio.toFixed(2)}:1`
          },
             ratio === null ? "" : ratio.toFixed(1)));
    return el(
        "span", {class: "tk-cell", role: "cell", "data-shared": value.shared && mode !== table.modes[0] ? "" : null},
        ...parts);
  }

  function tokenRow(row, columns) {
    const problem = Object.values(row.values).find(value => value.problems.length)?.problems[0];
    const where = row.documents.map(d => `${d.path} ${d.count}`).concat(row.aliases ? [`별칭 ${row.aliases}`] : []);
    return el(
        "div", {class: "tv-row", role: "row", "data-path": row.path, style: `grid-template-columns:${columns}`},
        el("span", {class: "tv-name", role: "rowheader"},
           el("code", {class: "tk-name", "data-tip": row.description || row.name, text: row.path}),
           problem ? el("span", {class: "tk-problem", text: problem.message}) : null),
        ...table.modes.map(mode => valueCell(row, mode)), el("span", {
          class: "ui-badge tv-uses",
          role: "cell",
          "data-tip": where.length ? "쓰는 곳: " + where.join(", ") : "쓰는 곳 없음",
          text: String(row.uses)
        }),
        studioIconButton(icon("edit"), "이름 바꾸기", () => renameToken(row), {class: "ui-icon-quiet ui-icon-compact"}),
        studioIconButton(icon("trash"), "지우기", () => deleteToken(row), {class: "ui-icon-quiet ui-icon-compact"}));
  }

  async function startTokens() {
    try {
      await call("/token-edit", {action: "init"});
      await refresh();
    } catch (error) {
      toast(error.message);
    }
  }

  async function renameToken(row) {
    const input = el("input", {class: "ui-input", value: row.path, "aria-label": "새 이름", spellcheck: "false"});
    await openDialog({
      title: "토큰 이름 바꾸기",
      body: [el("p", {}, `${row.name}를 쓰는 별칭과 라이브러리 문서의 var()도 함께 고쳐요.`)],
      input,
      actions: [{value: "close", label: "닫기", dismiss: true}, {value: "rename", label: "이름 바꾸기", primary: true}],
      async onSubmit(to) {
        if (to === row.path) return;
        const plan =
            await call("/token-edit", {action: "rename", path: row.path, to, dryRun: true, stamp: table.stamp});
        const list = [...plan.files.map(name => "토큰 " + name), ...plan.documents.map(name => "문서 " + name)];
        if (plan.documents.length && !await confirmDialog({
              title: "이 파일들을 고쳐요",
              message: el("ul", {class: "tk-list"}, ...list.map(item => el("li", {}, item))),
              confirm: "고치기"
            }))
          return;
        await edit({action: "rename", path: row.path, to});
        toast(`${row.path} → ${to}`);
      }
    });
  }

  async function deleteToken(row) {
    if (row.uses) {
      const items = [
        ...row.documents.map(d => `${d.path} (${d.count})`),
        ...(row.aliases ? [`다른 토큰의 별칭 ${row.aliases}개`] : [])
      ];
      await alertDialog({
        title: "쓰는 곳이 있어 지울 수 없어요",
        message: el("ul", {class: "tk-list"}, ...items.map(item => el("li", {}, item)))
      });
      return;
    }
    if (!await confirmDialog(
            {title: `${row.name} 지우기`, message: "토큰 파일에서 지워요.", confirm: "지우기", danger: true}))
      return;
    try {
      await edit({action: "delete", path: row.path});
    } catch (error) {
      toast(error.message);
    }
  }

  async function addToken() {
    const name = el("input", {class: "ui-input", "aria-label": "이름", placeholder: "color.card", spellcheck: "false"});
    let type = "color";
    const typePick = selectInput(GROUPS, type, value => {
      type = value;
      text.setAttribute("list", "tk-alias-" + value);
    }, {"aria-label": "타입"});
    const text = el("input", {
      class: "ui-input",
      "aria-label": "값",
      placeholder: "#ffffff 또는 {color.bg}",
      list: "tk-alias-color",
      spellcheck: "false"
    });
    await openDialog({
      title: "토큰 추가",
      input: name,
      body: [field("이름", name), field("타입", typePick), field("값", text)],
      actions: [{value: "close", label: "닫기", dismiss: true}, {value: "add", label: "추가", primary: true}],
      async onSubmit(path) {
        await edit({action: "add", path, type, text: text.value});
      }
    });
  }

  return {render, refresh, focus: () => (search.root.hidden ? root.querySelector("button") : search.input)?.focus()};
}
