// new-document.mjs — 프로젝트 안에 새로 만드는 문서에 라이브러리 토큰·컴포넌트 블록을 넣는다.
// 저장할 때 편집기가 넣는 블록과 같아서, 처음 열 때부터 "토큰 바뀜"이나 저장할 변경이 생기지 않는다.
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import {dirname} from "node:path";

import {layerCss, withTokenBlock} from "../tokens/token-block.mjs";
import {loadProjectTokens, projectRoot} from "../tokens/project-tokens.mjs";
import {withComponentBlock} from "../../ui/components.mjs";

/**
 * 프로젝트 밖이면 그대로 둔다. 토큰 파일이 없거나 깨졌으면 토큰 블록은 넣지 않는다.
 * @param {string} file 작업 사본 HTML @param {string} target 만들 문서 경로(아직 없어도 된다)
 * @returns {Promise<boolean>} 바꿨는지
 */
export async function embedProjectBlocks(file, target) {
  const root = existsSync(dirname(target)) ? await projectRoot(dirname(target)) : null;
  if (!root) return false;
  // 마스터를 읽는 모듈은 이 문서 세션 모듈을 다시 부르므로 쓸 때 불러온다
  const {documentComponents} = await import("../components/project-components.mjs");
  const html = readFileSync(file, "utf8");
  const components = await documentComponents(root, html);
  const project = await loadProjectTokens(root);
  const usable = project.files.length && !project.problems.some(problem => !problem.path);
  // 저장 순서와 같게: 컴포넌트 블록을 넣고 그 앞에 토큰 블록
  let next = withComponentBlock(html, components.css);
  if (usable) next = withTokenBlock(next, layerCss(project.css));
  if (next === html) return false;
  writeFileSync(file, next);
  return true;
}
