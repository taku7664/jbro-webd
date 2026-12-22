// hosted-menus.mjs — 문서 탭(iframe) 도구의 메뉴를 통합 화면 메뉴 바 하나로 합친다.
// 도구 화면이 따로 "…" 메뉴를 그리면 같은 명령이 두 곳에 생기므로(파일·보기 중복), 통합 화면이 맡겠다고 답하면
// 도구는 자기 버튼을 숨기고 메뉴 내용만 넘긴다. 함수는 메시지로 보낼 수 없어 항목마다 경로("0/3/1")를 붙여 보내고,
// 통합 화면이 그 경로로 실행을 부탁한다. 답이 없으면(단독 창·옛 통합 화면) 도구는 자기 버튼을 그대로 쓴다.
// 경로는 스냅숏마다 뜻이 다르다(버전 목록이 바뀌면 "0/1/0"이 다른 버전). 그래서 실행은 스냅숏 ID와 함께 보내고,
// 도구는 그 스냅숏을 만들 때의 함수로 실행한다. 너무 오래된 스냅숏이나 다른 탭의 스냅숏은 실행하지 않는다.
//
// 메시지(모두 type이 "jbro-studio:menus-…"):
//   도구 → 통합 화면  offer                      도구가 메뉴를 넘길 수 있다
//   통합 화면 → 도구  host                       통합 화면이 메뉴를 맡는다(도구는 버튼을 숨김)
//   통합 화면 → 도구  request {id}               지금 상태의 메뉴를 보내 달라
//   도구 → 통합 화면  snapshot {id, menus}       직렬화한 메뉴
//   통합 화면 → 도구  run {id, path}             그 스냅숏의 그 항목 실행

const OFFER = "jbro-studio:menus-offer", HOST = "jbro-studio:menus-host", REQUEST = "jbro-studio:menus-request",
      SNAPSHOT = "jbro-studio:menus-snapshot", RUN = "jbro-studio:menus-run";
const FIELDS = ["label", "icon", "key", "tip", "disabled", "checked", "toggle", "danger"];
// 도구가 기억하는 최근 스냅숏 수. 메뉴를 열어 둔 사이 목록이 몇 번 갱신돼도 보이는 항목은 그대로 실행된다.
const KEEP = 8;

/**
 * 메뉴를 메시지로 보낼 수 있게 펼친다. 하위 메뉴는 지금 상태로 읽고, 숨긴 항목은 뺀다.
 * @param {{label: string, items: Function|object[]}[]} menus
 * @returns {{menus: object[], actions: Map<string, Function>}} actions는 경로 → 실행 함수
 */
export function serializeMenus(menus) {
  const actions = new Map();
  const read = (items, prefix) => (typeof items === "function" ? items() : items ?? []).flatMap((item, index) => {
    if (item === null) return [null];
    if (!item || item.hidden) return [];
    const path = prefix + index;
    const out = Object.fromEntries(FIELDS.filter(key => item[key] !== undefined).map(key => [key, item[key]]));
    out.path = path;
    if (item.sub)
      out.sub = read(item.sub, path + "/");
    else if (item.run)
      actions.set(path, item.run);
    return [out];
  });
  return {menus: menus.map((menu, index) => ({label: menu.label, items: read(menu.items, index + "/")})), actions};
}

/**
 * 통합 화면 메뉴와 도구 메뉴를 합친다. 이름이 같은 메뉴는 통합 화면 항목 뒤에 구분선을 두고 도구 항목을 잇고,
 * 이름이 같은 항목은 통합 화면 것만 둔다. 메뉴 순서는 도구 순서를 따르고 통합 화면에만 있는 메뉴는 끝에 둔다.
 * @param {{label: string, items: Function|object[]}[]} shell
 * @param {object[]} tool serializeMenus의 menus
 * @param {(path: string) => void} run 도구 항목 실행
 * @returns {{label: string, items: () => object[]}[]}
 */
export function mergeMenus(shell, tool, run) {
  const live = items => (typeof items === "function" ? items() : items) ?? [];
  const bind = items => items.map(item => {
    if (item === null) return null;
    const {path, sub, ...rest} = item;
    if (sub) return {...rest, sub: bind(sub)};
    return {
      ...rest,
      run: () => {
        // 메뉴를 연 채로 누르는 스위치는 답을 기다리지 않고 바로 뒤집어 보인다(다음 스냅숏이 실제 상태로 맞춘다)
        if (item.toggle) item.checked = !item.checked;
        run(path);
      }
    };
  });
  const own = new Map(shell.map(menu => [menu.label, menu]));
  const merged = tool.map(menu => {
    const mine = own.get(menu.label);
    own.delete(menu.label);
    if (!mine) return {label: menu.label, items: () => bind(menu.items)};
    return {
      label: menu.label,
      items: () => {
        const base = live(mine.items);
        const names = new Set(base.filter(Boolean).map(item => item.label));
        const extra = bind(menu.items.filter(item => item === null || !names.has(item.label)));
        return extra.some(Boolean) ? [...base, null, ...extra] : base;
      }
    };
  });
  return [...merged, ...own.values()];
}

/**
 * 스냅숏별 실행 함수 표. 최근 limit개만 기억하고, 모르는 스냅숏·경로는 실행하지 않는다.
 * @param {number} [limit]
 * @returns {{add: (id: unknown, actions: Map<string, Function>) => void, run: (id: unknown, path: unknown) => boolean}}
 */
function createActionTables(limit = KEEP) {
  const tables = new Map();
  return {
    add(id, actions) {
      tables.delete(id);
      tables.set(id, actions);
      while (tables.size > limit)
        tables.delete(tables.keys().next().value);
    },
    run(id, path) {
      const action = tables.get(id)?.get(String(path));
      if (!action) return false;
      action();
      return true;
    }
  };
}

/**
 * 도구 쪽: 부모 창이 통합 화면이면 메뉴를 넘긴다.
 * @param {{label: string, items: Function|object[]}[]} menus
 * @param {{onHosted?: () => void, target?: Window}} [options] onHosted: 통합 화면이 맡았을 때(자기 메뉴 버튼 숨기기)
 * @returns {{dispose: () => void}}
 */
export function offerMenus(menus, {onHosted = () => {}, target = window.parent} = {}) {
  if (!target || target === window) return {dispose() {}};
  const tables = createActionTables();
  let origin = null;
  const receive = event => {
    if (event.source !== target || (origin && event.origin !== origin)) return;
    const type = event.data?.type;
    if (type === HOST) {
      origin = event.origin;
      onHosted();
    } else if (type === REQUEST && origin) {
      const snapshot = serializeMenus(menus);
      tables.add(event.data.id, snapshot.actions);
      target.postMessage({type: SNAPSHOT, id: event.data.id, menus: snapshot.menus}, origin);
    } else if (type === RUN && origin) {
      tables.run(event.data.id, event.data.path);
    }
  };
  window.addEventListener("message", receive);
  target.postMessage({type: OFFER}, document.referrer ? new URL(document.referrer).origin : "*");
  return {dispose: () => window.removeEventListener("message", receive)};
}

/**
 * 통합 화면 쪽: 도구가 메뉴를 넘기면 받아 둔다. 지금 문서 창(frame())의 메뉴만 쓴다.
 * @param {{frame: () => HTMLIFrameElement|null, change: () => void}} options change: 받은 메뉴가 바뀌었을 때
 * @returns {{menus: () => {id: number, menus: object[]}|null, refresh: () => Promise<void>,
 *   run: (id: number, path: string) => void}} run: 그 스냅숏을 받은 탭이 지금 탭일 때만 실행을 부탁한다
 */
export function createMenuHost({frame, change}) {
  const offered = new WeakSet();
  const snapshots = new WeakMap();
  // 탭마다 받은 스냅숏 ID(열어 둔 메뉴가 바로 전 스냅숏일 수 있다). 다른 탭의 ID로는 실행하지 않는다.
  const received = new WeakMap();
  const wasSent = (target, id) => received.get(target)?.has(id) ?? false;
  let seq = 0;
  const pending = new Map();
  const originOf = target => {
    try {
      return new URL(target.src).origin;
    } catch {
      return null;
    }
  };
  window.addEventListener("message", event => {
    const type = event.data?.type;
    if (type !== OFFER && type !== SNAPSHOT) return;
    const target = [...document.querySelectorAll("iframe")].find(f => f.contentWindow === event.source);
    if (!target || event.origin !== originOf(target)) return;
    if (type === OFFER) {
      offered.add(target);
      target.contentWindow.postMessage({type: HOST}, event.origin);
      if (target === frame()) refresh();
      return;
    }
    const done = pending.get(event.data.id);
    if (!done || done.target !== target || !Array.isArray(event.data.menus)) return;
    pending.delete(event.data.id);
    const ids = received.get(target) ?? new Set();
    ids.add(event.data.id);
    if (ids.size > KEEP) ids.delete(ids.values().next().value);
    received.set(target, ids);
    snapshots.set(target, {id: event.data.id, menus: event.data.menus});
    if (target === frame()) change();
    done.resolve();
  });
  /** 지금 문서 창에 메뉴를 다시 달라고 한다(메뉴를 열기 직전·탭을 바꿀 때). 답을 0.5초까지 기다린다. */
  function refresh() {
    const target = frame();
    if (!target || !offered.has(target)) {
      change();
      return Promise.resolve();
    }
    const id = ++seq;
    return new Promise(resolve => {
      pending.set(id, {target, resolve});
      target.contentWindow?.postMessage({type: REQUEST, id}, originOf(target));
      setTimeout(() => {
        if (pending.delete(id)) resolve();
      }, 500);
    });
  }
  return {
    menus: () => {
      const target = frame();
      return target && offered.has(target) ? snapshots.get(target) ?? null : null;
    },
    refresh,
    run: (id, path) => {
      const target = frame();
      if (!target || !offered.has(target) || !wasSent(target, id)) return;
      target.contentWindow?.postMessage({type: RUN, id, path}, originOf(target));
      // 실행으로 바뀐 체크·사용 가능 상태를 다음에 열 때 보이게
      setTimeout(refresh, 100);
    }
  };
}
