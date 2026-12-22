// loading.mjs — 공용 로딩 표시. showLoading: 영역 위에 덮개와 스피너(도구 탭을 열 때처럼 영역 하나가 통째로 뜰 때).
// showSkeleton: 자리 표시(카드 미리보기처럼 여러 개가 따로 뜰 때). 스피너는 짧게 끝나면 깜빡이지 않게 조금 늦게 나타난다(loading.css).
export function showLoading(host, {label = "불러오는 중"} = {}) {
  const box = document.createElement("div");
  box.className = "ui-loading";
  box.setAttribute("role", "status");
  box.setAttribute("aria-label", label);
  box.innerHTML = "<span class=\"ui-spinner\" aria-hidden=\"true\"></span>";
  host.setAttribute("aria-busy", "true");
  host.append(box);
  let done = false;
  return function hide() {
    if (done) return;
    done = true;
    host.removeAttribute("aria-busy");
    box.classList.add("is-done");
    setTimeout(() => box.remove(), 200);
  };
}

// 스켈레톤: host 안에 자리 표시를 깔고 host의 다른 내용은 가린다. target(iframe·img 등)이 load되면 걷는다.
// 여러 개를 동시에 불러와도 각자 다 뜬 것부터 걷힌다. onLoad는 걷기 직전에 부른다(예: 불러온 문서 손보기).
// 반환: 직접 걷는 함수(load 말고 다른 때 끝날 때).
export function showSkeleton(host, target, {onLoad} = {}) {
  const skeleton = document.createElement("span");
  skeleton.className = "ui-skeleton";
  skeleton.setAttribute("aria-hidden", "true");
  host.classList.add("ui-skeleton-host");
  host.setAttribute("aria-busy", "true");
  host.append(skeleton);
  let done = false;
  const hide = () => {
    if (done) return;
    done = true;
    host.classList.remove("ui-skeleton-host");
    host.removeAttribute("aria-busy");
    skeleton.remove();
  };
  target?.addEventListener("load", () => {
    if (!done) onLoad?.();
    hide();
  }, {once: true});
  return hide;
}

// 진행 막대: 오래 걸리고 진행률을 아는 일(생성·내보내기처럼 단계를 세는 작업). 몇 초 안에 끝나는 일에는 스피너를 쓴다.
// total이 없으면 진행률을 모르는 모양으로 둔다(값 대신 움직임만).
// 반환: { root, set(done, total), describe(문구) }
export function progressBar({done = 0, total = null, label = ""} = {}) {
  const root = document.createElement("span");
  root.className = "ui-progress";
  root.setAttribute("role", "progressbar");
  const fill = document.createElement("span");
  fill.className = "ui-progress-fill";
  root.append(fill);
  const set = (value, steps = total) => {
    total = Number.isFinite(steps) && steps > 0 ? steps : null;
    done = Number.isFinite(value) && value > 0 ? value : 0;
    const rate = total ? Math.min(1, done / total) : 0;
    root.classList.toggle("is-unknown", !total);
    fill.style.scale = `${rate} 1`;  // 막대 길이만 바꾼다(모양 값은 CSS에 둔다)
    if (total) {
      root.setAttribute("aria-valuemin", "0");
      root.setAttribute("aria-valuemax", String(total));
      root.setAttribute("aria-valuenow", String(Math.min(done, total)));
    } else
      for (const name of ["aria-valuemin", "aria-valuemax", "aria-valuenow"])
        root.removeAttribute(name);
  };
  const describe = (text) => {
    if (text)
      root.setAttribute("aria-valuetext", text);
    else
      root.removeAttribute("aria-valuetext");
  };
  set(done, total);
  describe(label);
  return {root, set, describe};
}
