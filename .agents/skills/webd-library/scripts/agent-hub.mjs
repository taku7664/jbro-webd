// agent-hub.mjs — 열린 편집기들의 코멘트를 AI(Claude 채널 서버)에 넘기고, AI의 답글을 그 편집기에 돌려준다.
// 홈 서버가 하나 만들고, 편집기 서버는 문서마다 붙었다 떨어진다. 저장은 편집기 작업 사본에서 한다(review.mjs).

const WORKING_MS = 10 * 60 * 1000;  // AI가 이 시간 안에 답하지 않으면 "답하는 중" 표시를 내린다

/** @returns {object} attach·subscribe·act */
export function createAgentHub() {
  const docs = new Map();  // 문서 키(라이브러리 기준 경로) → {name, act, notify}
  const agents = new Set();  // 코멘트를 받을 리스너
  const working = new Map();  // "키|스레드" → 타이머

  function setWorking(key, thread, on) {
    const id = key + "|" + thread;
    clearTimeout(working.get(id));
    working.delete(id);
    if (on) working.set(id, setTimeout(() => setWorking(key, thread, false), WORKING_MS).unref());
    docs.get(key)?.notify({agent: {thread, working: on}});
  }
  function doc(key) {
    const live = docs.get(key);
    if (!live) throw Object.assign(new Error(`열린 편집기가 없는 문서입니다: ${key}`), {code: 3});
    return live;
  }
  return {
    /** 편집기 하나를 붙인다. @returns {() => void} 떼기 */
    attach(key, {name, act, notify}) {
      docs.set(key, {name, act, notify});
      return () => {
        if (docs.get(key)?.act === act) docs.delete(key);
      };
    },
    /** 편집기에서 사용자가 코멘트를 달거나 이어서 요청했다. AI가 붙어 있지 않으면 아무 일도 없다. */
    userComment(key, thread, kind) {
      if (!agents.size || !docs.has(key)) return;
      const event = {
        type: "comment",
        doc: key,
        name: docs.get(key).name,
        kind,
        thread: thread.id,
        target: thread.label ?? "",
        text: kind === "request" ? thread.replies.at(-1)?.text ?? thread.text : thread.text
      };
      for (const listener of agents)
        listener(event);
    },
    /** AI 리스너를 붙인다. @returns {() => void} 떼기 */
    subscribe(listener) {
      agents.add(listener);
      return () => agents.delete(listener);
    },
    get connected() {
      return agents.size;
    },
    /** 열린 문서 목록(AI가 어느 문서에 답할 수 있는지 볼 때) */
    documents: () => [...docs].map(([key, {name}]) => ({doc: key, name})),
    /**
     * AI가 코멘트를 읽거나 답한다. show는 "답하는 중"을 켜고, 답글·적용은 끈다.
     * @param {string} key @param {string} action @param {object} input
     */
    act(key, action, input) {
      const live = doc(key);
      if (action === "show") setWorking(key, input.thread, true);
      try {
        const result = live.act(action, input);
        if (action === "reply" || action === "apply") setWorking(key, input.thread, false);
        return result;
      } catch (error) {
        if (action !== "show") setWorking(key, input.thread, false);
        throw error;
      }
    }
  };
}
