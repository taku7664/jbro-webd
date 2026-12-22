// studio-entry.mjs — 홈 서버(home-server.mjs)가 문서를 열 때 부르는 편집기 진입점. 문서마다 작업 사본과 서버를 하나씩 연다.
import {blankDocument, documentThumbnail, fileTarget, openDocument} from "../features/document/document-session.mjs";
import {planImport as presetPlan, runImport as runPresetImport} from "../features/import/import-presets.mjs";
import {libDir} from "../features/import/library-entries.mjs";
import {startEditor} from "./editor-server.mjs";
import {setStudioRoot} from "./studio-link.mjs";

/** 여는 파일을 서버 없이 확인한다. @param {string} raw @returns {{target: string, label: string, kind: string}} */
export function target(raw) {
  const {target, label, kind} = fileTarget(raw);
  return {target, label, kind};
}

/** 파일 탭마다 작업 사본과 서버를 하나씩 연다. hub가 있으면 코멘트를 AI에 잇는다. @param {{studioRoot?: string, home?: string, hub?: object}} [options] @returns {object} */
export function start({studioRoot, home, hub} = {}) {
  setStudioRoot(studioRoot);
  const sessions = new Map();
  let closing = false;
  async function release(key, discard = false) {
    const live = sessions.get(key);
    if (!live) return;
    sessions.delete(key);
    try {
      await live.server.close();
      if (discard) live.workspace.draft(null);
    } finally {
      live.workspace.cleanup();
    }
  }
  return {
    release,
    ownsOrigin: origin => [...sessions.values()].some(({server}) => new URL(server.url).origin === origin),
    async close() {
      closing = true;
      await Promise.all([...sessions.keys()].map(key => release(key)));
    },
    async link(raw) {
      if (closing) throw new Error("편집기가 닫혔습니다.");
      const workspace = await openDocument(fileTarget(raw), home);
      try {
        const server =
            await startEditor({lib: workspace.lib, id: workspace.id, workspace, openOther: this.link.bind(this), hub});
        sessions.set(workspace.session, {server, workspace});
        if (closing) {
          await release(workspace.session);
          throw new Error("편집기가 닫혔습니다.");
        }
        const url = new URL(server.url);
        url.searchParams.set("session", workspace.session);
        return url.href;
      } catch (error) {
        workspace.cleanup();
        throw error;
      }
    }
  };
}

/** 가져올 프리셋 목록. from이 없으면 예전 프리셋 보관함이다. 쓰는 것은 없다. @returns {Promise<{items: object[]}>} */
export function planImport({root, from, studioRoot}) {
  setStudioRoot(studioRoot);
  return presetPlan({root, from: from ?? libDir()});
}

/** 고른 프리셋(ids)을 프로젝트로 복사한다. 진행률과 취소는 작업 표시줄에서 본다. */
export async function runImport({root, from, ids, home, studioRoot}) {
  return runPresetImport(await planImport({root, from, studioRoot}), {ids, home});
}

/** 통합 화면이 프로젝트 폴더와 파일 이름을 검증한 뒤 호출한다. */
export function createBlank({path, home, studioRoot}) {
  setStudioRoot(studioRoot);
  return blankDocument(path, home);
}

/** 카드 보기에 쓰는 .jwebd 한 장. HTML은 어떤 스크립트를 쓰는지 모르므로 그리지 않는다. */
export function fileThumbnail({path, studioRoot}) {
  setStudioRoot(studioRoot);
  return /\.jwebd$/i.test(path) ? documentThumbnail(path) : null;
}
