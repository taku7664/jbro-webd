import { runCli } from "../skills/webd-library/scripts/library.mjs";

process.exitCode = runCli(["open", ...process.argv.slice(2)]);
