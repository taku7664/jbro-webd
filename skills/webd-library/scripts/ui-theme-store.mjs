import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { isUiTheme } from "../editor/ui-themes.mjs";

const filename = ".ui-theme.json";

export function readUiTheme(lib) {
  try {
    const theme = JSON.parse(readFileSync(join(lib, filename), "utf8"))?.theme;
    return isUiTheme(theme) ? theme : "system";
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return "system";
    throw error;
  }
}

export function writeUiTheme(lib, theme) {
  if (!isUiTheme(theme)) throw Object.assign(new Error("알 수 없는 화면 테마입니다. theme list에서 ID를 확인하세요."), { status: 400 });
  mkdirSync(lib, { recursive: true });
  const temp = join(lib, filename + "." + randomUUID());
  try {
    writeFileSync(temp, JSON.stringify({ theme }) + "\n", { flag: "wx" });
    renameSync(temp, join(lib, filename));
  } finally { rmSync(temp, { force: true }); }
  return theme;
}
