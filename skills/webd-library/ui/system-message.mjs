// 디자인 시스템 출력 결과를 편집기 알림 한 줄로 만든다. CLI와 같은 결과 필드(written·skipped·removed·warnings)를 읽는다.

/**
 * @param {{out: string, written: string[], skipped?: string[], removed?: string[], warnings?: string[]}} data
 * @returns {string}
 */
export function systemBuildMessage({out, written, skipped = [], removed = [], warnings = []}) {
  const parts = [`디자인 시스템 파일 ${written.length}개를 만들었어요: ${out}`];
  if (skipped.length) parts.push(`기록에 없는 같은 내용 파일 ${skipped.length}개는 그대로 뒀어요`);
  if (removed.length) parts.push(`사라진 조각 ${removed.length}개를 지웠어요`);
  if (warnings.length) parts.push(`경고 ${warnings.length}개: ${warnings[0]}`);
  return parts.join(" · ");
}
