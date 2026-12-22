import assert from "node:assert/strict";
import test from "node:test";

import {historyTime} from "../skills/webd-library/ui/version-time.mjs";

test("서버는 이력 시각을, 검토 패널은 같은 초의 사본 번호까지 표시한다", () => {
  const file = "2026-01-02T030405+0900-2.html";
  assert.equal(historyTime(file), "2026-01-02 03:04:05");
  assert.equal(historyTime(file, true), "2026-01-02 03:04:05 · 2");
  assert.equal(historyTime("legacy.html"), "legacy");
  assert.equal(historyTime("legacy.html", true), "legacy.html");
});
