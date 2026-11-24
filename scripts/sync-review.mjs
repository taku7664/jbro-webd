// WebD에서 완성한 편집기 공용 모듈을 독립 설치되는 H2A 스킬에 반영한다.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [peer, mode = "--check", ...extra] = process.argv.slice(2);
if (!peer || extra.length || !["--check", "--write"].includes(mode)) {
  throw new Error("사용법: node scripts/sync-review.mjs <H2A 저장소 경로> [--check|--write]");
}
const webd = fileURLToPath(new URL("../skills/webd-library/", import.meta.url));
const h2a = resolve(peer, "skills/h2a");
if (!existsSync(resolve(h2a, "SKILL.md"))) throw new Error("H2A 원본 스킬 경로를 찾지 못했습니다.");
const files = ["editor/state-icons.mjs", "editor/element-heading.mjs", "editor/element-heading.css", "editor/tree-selection.css", "editor/review-panel.mjs", "editor/review-ui.mjs", "editor/review.css", "editor/html-review.mjs",
  "editor/guidelines-panel.mjs", "editor/guidelines.css", "scripts/guidelines.mjs",
  "editor/review-targets.mjs", "scripts/review.mjs", "scripts/review-diff.mjs",
  "editor/ui-themes.mjs", "editor/ui-themes.css", "scripts/ui-theme-store.mjs"];
const source = path => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const changes = files.map(file => ({ file, content: source(resolve(webd, file)), dest: resolve(h2a, file) }))
  .filter(({content, dest}) => !existsSync(dest) || source(dest) !== content);
if (changes.length && mode === "--check") {
  throw new Error("H2A와 다른 공용 파일: " + changes.map(item => item.file).join(", "));
}
for (const {file, content, dest} of changes) {
  writeFileSync(dest, content);
  console.log("H2A에 반영: " + file);
}
console.log("WebD · H2A 공용 모듈 " + files.length + "개 일치");
