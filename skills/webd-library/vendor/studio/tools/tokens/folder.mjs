// folder.mjs — 토큰 폴더(`*.tokens.json`과 `*.resolver.json`)를 읽어 모드별 토큰과 CSS를 만든다.
// Resolver(DTCG 2025.10)는 sets·modifiers·resolutionOrder 중 아래만 지원한다.
//   - source: 같은 폴더 기준 상대 경로 `{"$ref": "base.tokens.json"}` 또는 그 자리에 쓴 토큰 객체
//   - context의 `{"$ref": "#/sets/<이름>"}`, resolutionOrder의 `#/sets/<이름>`·`#/modifiers/<이름>`과 type이 적힌 인라인 항목
//   - CSS 모드로 펼치는 modifier는 하나(이름이 theme이거나 하나뿐인 것). 기본 context가 `:root`가 된다.
// Resolver가 없으면 폴더의 `*.tokens.json`을 이름순으로 겹친 한 모드(light)로 본다.

import {existsSync, readdirSync, readFileSync} from "node:fs";
import {basename, dirname, join, resolve, sep} from "node:path";
import {buildStylesheet, cssDeclarations, cssName} from "./css.mjs";
import {flattenTokens, PROBLEMS, resolveTokens} from "./dtcg.mjs";

export const RESOLVER_VERSION = "2025.10";
const DEFAULT_MODE = "light";

/**
 * @typedef {{path: string, code: string, message: string, source?: string, mode?: string}} Problem
 * @typedef {{name: string, files: string[], tokens: ReturnType<typeof resolveTokens>}} Mode
 *   files는 그 모드가 읽은 토큰 파일 이름(겹치는 순서)
 */

/**
 * 토큰 폴더를 읽는다. 폴더가 없으면 토큰이 없는 결과를 돌려준다. 파일이 깨져도 던지지 않고 문제로 남긴다.
 * @param {string} folder
 * @returns {{folder: string, files: string[], modes: Mode[], problems: Problem[], css: string}}
 */
export function loadTokenFolder(folder) {
  const empty = {folder, files: [], modes: [], problems: [], css: ""};
  if (!existsSync(folder)) return empty;
  const names = readdirSync(folder).filter(name => /\.(tokens|resolver)\.json$/i.test(name)).sort();
  const problems = [], files = names.map(name => join(folder, name));
  const cache = new Map();
  const readJson = file => {
    if (!cache.has(file)) {
      try {
        cache.set(file, JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")));
      } catch (error) {
        problems.push({
          path: "",
          code: PROBLEMS.badValue,
          message: `JSON을 읽지 못했습니다: ${error.message}`,
          source: basename(file)
        });
        cache.set(file, null);
      }
    }
    return cache.get(file);
  };

  const resolverName = names.find(name => /\.resolver\.json$/i.test(name));
  const plan = resolverName ? planFromResolver(join(folder, resolverName), readJson, problems) :
                              [{name: DEFAULT_MODE, sources: names.map(name => ({file: join(folder, name)}))}];
  const modes = plan.map(({name, sources}) => {
    const merged = new Map();
    for (const source of sources) {
      const doc = source.inline ?? readJson(source.file);
      if (!doc) continue;
      const label = source.file ? basename(source.file) : "(resolver)";
      const flat = flattenTokens(doc, label);
      problems.push(...flat.problems);
      for (const [path, token] of flat.tokens)
        merged.set(path, token);
    }
    const used = [...new Set(sources.filter(source => source.file).map(source => basename(source.file)))];
    return {name, files: used, tokens: resolveTokens(merged)};
  });
  for (const mode of modes)
    for (const token of mode.tokens.values())
      for (const problem of token.problems)
        problems.push({path: token.path, ...problem, source: token.source, mode: mode.name});
  checkNames(modes, problems);
  const css = buildStylesheet(modes.map(mode => ({name: mode.name, decls: cssDeclarations(mode.tokens)})));
  return {folder, files, modes, problems: dedupe(problems), css};
}

// 서로 다른 경로가 같은 CSS 변수 이름이 되는지(`a.b-c`와 `a-b.c`) 모드마다 본다.
// 겹친 토큰은 모두 문제로 두고 값을 비워 CSS에서 뺀다. 한쪽 값이 다른 쪽을 조용히 덮지 않게 한다.
function checkNames(modes, problems) {
  for (const mode of modes) {
    const byName = new Map();
    for (const token of mode.tokens.values())
      byName.set(cssName(token.path), [...(byName.get(cssName(token.path)) ?? []), token]);
    for (const [name, tokens] of byName) {
      if (tokens.length < 2) continue;
      const message = `${name} 이름을 ${tokens.map(token => token.path).join(", ")} 토큰이 함께 씁니다.`;
      for (const token of tokens) {
        token.problems.push({code: PROBLEMS.badName, message});
        token.value = null;
        problems.push({path: token.path, code: PROBLEMS.badName, message, source: token.source, mode: mode.name});
      }
    }
  }
}

function dedupe(problems) {
  const seen = new Set();
  return problems.filter(p => {
    const key = [p.path, p.code, p.message, p.source].join("\u0000");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Resolver 문서를 모드별 source 목록으로 편다. */
function planFromResolver(file, readJson, problems) {
  const doc = readJson(file);
  const fail = message => {
    problems.push({path: "", code: PROBLEMS.unsupportedFeature, message, source: basename(file)});
    return [];
  };
  if (!doc) return [];
  if (doc.version !== RESOLVER_VERSION) return fail(`version은 "${RESOLVER_VERSION}"이어야 합니다.`);
  if (!Array.isArray(doc.resolutionOrder)) return fail("resolutionOrder 목록이 없습니다.");
  const base = dirname(file);
  const sets = doc.sets ?? {}, modifiers = doc.modifiers ?? {};

  const sourceOf = item => {
    if (item && typeof item.$ref === "string") {
      if (item.$ref.startsWith("#/sets/")) return setSources(item.$ref.slice("#/sets/".length));
      if (item.$ref.includes("#") || /^[a-z]+:/i.test(item.$ref)) {
        fail(`${item.$ref}: 파일 안 위치와 원격 주소는 지원하지 않습니다.`);
        return [];
      }
      const target = resolve(base, item.$ref);
      if (!target.startsWith(base + sep)) {
        fail(`${item.$ref}: 토큰 폴더 밖 파일은 읽지 않습니다.`);
        return [];
      }
      return [{file: target}];
    }
    return item && typeof item === "object" ? [{inline: item}] : [];
  };
  const setSources = name => {
    const set = sets[name];
    if (!set || !Array.isArray(set.sources)) {
      fail(`#/sets/${name} 세트가 없거나 sources가 없습니다.`);
      return [];
    }
    return set.sources.flatMap(sourceOf);
  };

  // resolutionOrder를 [세트 source…] 또는 {modifier} 칸으로 편다.
  const steps = doc.resolutionOrder.map(item => {
    const ref = typeof item?.$ref === "string" ? item.$ref : null;
    if (ref?.startsWith("#/sets/")) return {sources: setSources(ref.slice("#/sets/".length))};
    if (ref?.startsWith("#/modifiers/")) {
      const name = ref.slice("#/modifiers/".length);
      return modifiers[name] ? {modifier: name, ...modifiers[name]} :
                               (fail(`${ref} modifier가 없습니다.`), {sources: []});
    }
    if (item?.type === "set") return {sources: (item.sources ?? []).flatMap(sourceOf)};
    if (item?.type === "modifier") return {modifier: item.name, ...item};
    fail("resolutionOrder 항목을 알아보지 못했습니다.");
    return {sources: []};
  });
  const switches = steps.filter(step => step.modifier);
  const theme = switches.find(step => step.modifier === "theme") ?? (switches.length === 1 ? switches[0] : null);
  if (switches.length > 1) fail("modifier는 하나만 모드로 펼칩니다. 나머지는 기본 context로 고정합니다.");

  const contextNames = theme ? Object.keys(theme.contexts ?? {}) : [DEFAULT_MODE];
  if (theme && !contextNames.length) return fail(`${theme.modifier} modifier에 contexts가 없습니다.`);
  const first = theme?.default && contextNames.includes(theme.default) ? theme.default : contextNames[0];
  const ordered = [first, ...contextNames.filter(name => name !== first)];
  return ordered.map(name => ({
                       name,
                       sources: steps.flatMap(step => {
                         if (!step.modifier) return step.sources;
                         const picked = step === theme ? name : (step.default ?? Object.keys(step.contexts ?? {})[0]);
                         return (step.contexts?.[picked] ?? []).flatMap(sourceOf);
                       }),
                     }));
}
