// 테스트 정리 도우미.
// Node 테스트 러너는 after 훅을 등록 순서대로 돌리고, 하나가 실패하면 뒤 훅을 건너뛴다.
// 서버·브라우저 하나라도 안 닫히면 그 테스트 파일 프로세스가 끝나지 않아 전체 실행이 멈추므로,
// 훅은 테스트마다 하나만 걸고 그 안에서 정리를 모두 실행한 뒤 실패를 모아 던진다.

/** 정리 작업을 적힌 순서대로 모두 실행한다. 중간에 실패해도 계속하고, 실패는 끝에 모아 던진다. */
export async function runAll(steps) {
  const errors = [];
  for (const step of steps) {
    try {
      await step?.();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length) throw new AggregateError(errors, `정리 ${errors.length}건 실패`);
}

const registry = new WeakMap();

/**
 * 테스트 t의 정리 목록에 넣는 함수를 돌려준다. 같은 t로 다시 부르면 같은 목록을 쓴다.
 * 자원을 연 바로 다음 줄에 등록하고, 끝날 때는 나중에 연 것부터(등록 반대 순서) 닫는다.
 */
export function cleanups(t) {
  let add = registry.get(t);
  if (add) return add;
  const steps = [];
  t.after(() => runAll([...steps].reverse()));
  add = (step) => {
    steps.push(step);
    return step;
  };
  registry.set(t, add);
  return add;
}
