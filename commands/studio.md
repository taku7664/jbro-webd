---
description: WebD 스튜디오 홈(가상 폴더·문서 카드)이나 문서 하나의 편집기를 브라우저에 띄운다
argument-hint: "[라이브러리 폴더 | 문서.jwebd] [--port 번호]"
allowed-tools: Bash
---

WebD 스튜디오를 연다. 사용자가 준 인자: `$ARGUMENTS`

1. 이미 이 세션에서 띄운 WebD 스튜디오 서버가 있으면 새로 띄우지 말고 그 서버를 쓰라고 알린다.
2. 아래 명령을 **백그라운드로** 실행한다(서버는 Ctrl+C 전까지 계속 돈다). 인자는 그대로 붙인다.
   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/studio.mjs" $ARGUMENTS
   ```
   - `--no-open`을 붙이지 않는다. 서버가 사용자 브라우저를 직접 연다(접속 토큰이 대화에 남지 않게).
   - 라이브러리는 인자가 없으면 `WEBD_STUDIO`, 그것도 없으면 `~/.webd/studio`.
3. 출력에서 "WebD 스튜디오:" 줄이 나왔는지만 확인하고, 주소의 토큰(`?t=` 뒤)은 대화에 옮기지 않는다. 포트 번호만 알린다.
4. 사용자에게 한국어로 짧게 알린다: 어느 라이브러리인지, 포트, 끄는 방법(이 세션에 서버를 꺼 달라고 하거나 백그라운드 작업 중지).

자세한 기능은 `skills/webd-library/SKILL.md`를 따른다.
