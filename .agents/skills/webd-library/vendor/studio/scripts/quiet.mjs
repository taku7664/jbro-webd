// quiet.mjs — node:sqlite의 "실험 기능" 경고만 감춘다(CLI 출력에 섞이지 않게). 다른 경고는 그대로 낸다.
// 가장 먼저 import해야 한다. Node는 경고를 'warning' 이벤트 기본 처리기로 출력하므로 그 처리기를 감싼다.
// 셸은 작업 기록(jobs.sqlite)과 라이브러리(libraries.sqlite)에 node:sqlite를 쓴다.
const defaults = process.listeners("warning");
process.removeAllListeners("warning");
process.on("warning", (warning) => {
  if (warning?.name === "ExperimentalWarning" && /SQLite/.test(warning.message)) return;
  for (const fn of defaults)
    fn(warning);
});
