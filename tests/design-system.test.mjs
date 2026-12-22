// 디자인 규칙 검사: 스튜디오의 CSS와 화면 코드(Git에 있는 것)는 공용 디자인 시스템 위반이 0개여야 한다.
// 규칙: vendor/studio/ui/kit/DESIGN.md · 검사 도구: vendor/studio/scripts/design-lint.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {studioModule} from "../skills/webd-library/scripts/studio-link.mjs";

const root = fileURLToPath(new URL("../skills/webd-library", import.meta.url));

test("디자인 규칙 위반 0개", async () => {
  const {lintRoot} = await studioModule("scripts/design-lint.mjs");
  const result = lintRoot(root, {kitPaths: ["vendor/studio/ui/kit/"]});
  assert.ok(Object.keys(result).length > 0, "검사한 CSS가 없습니다");
  const bad =
      Object.entries(result).flatMap(([file, r]) => r.violations.map((v) => `${file}:${v.line} [${v.rule}] ${v.text}`));
  assert.deepEqual(bad, []);
});
