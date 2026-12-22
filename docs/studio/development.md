# WebD 스튜디오 설치와 실행 경로

[WebD 스튜디오 개발 안내](README.md) · [사용 안내](../../skills/webd-library/SKILL.md)

| 작업 | 처음 읽을 코드 | 확인 방법 |
|---|---|---|
| 등록과 호출 | [Codex](../../.agents/plugin.json) · [Claude Code](../../.claude-plugin/plugin.json) · [/studio 명령](../../commands/studio.md) | 두 플러그인이 같은 [스킬](../../skills/webd-library/SKILL.md)로 이어지는지 확인합니다. |
| 명령 분기와 JSON | [library.mjs](../../skills/webd-library/scripts/library.mjs) · [공통 인자](../../skills/webd-library/scripts/cli-common.mjs) | [CLI 결과와 종료 코드](../../tests/cli-json.test.mjs) |
| 홈 서버·가상 폴더 | [home-server](../../skills/webd-library/scripts/home-server.mjs) · [home](../../skills/webd-library/ui/home.mjs) · [library-folders](../../skills/webd-library/features/library/library-folders.mjs) · [folders-cli](../../skills/webd-library/scripts/folders-cli.mjs) | [home](../../tests/home.test.mjs) · [home-browser](../../tests/home-browser.test.mjs) |
| 문서 열기와 썸네일 | [studio-entry.mjs](../../skills/webd-library/scripts/studio-entry.mjs) | [파일 대상](../../tests/document.test.mjs) · [썸네일](../../tests/thumbnail.test.mjs) |
| 공용 UI·도구 찾기 | [studio-link.mjs](../../skills/webd-library/scripts/studio-link.mjs) · [라이브러리 표지](../../skills/webd-library/vendor/studio/scripts/project.mjs) | [ui-themes](../../tests/ui-themes.test.mjs) |
| 편집기 서버 | [editor-server.mjs](../../skills/webd-library/scripts/editor-server.mjs) | [서버 요청과 저장 충돌](../../tests/editor.test.mjs) |

Windows [바로가기](../../webd-studio.cmd)와 [Claude 명령](../../commands/studio.md)은 같은 `open` 명령을 호출합니다. 기능별 실행 코드는 `features/`, 화면은 `ui/`, HTTP 처리는 `server/`, 명령과 진입점은 `scripts/`에 둡니다.

## vendor/studio

`skills/webd-library/vendor/studio`는 jbro-studio 플러그인(`plugins/studio`)의 공용 UI kit와 도구 사본입니다. jbro-webd가 혼자 돌도록 복사했고 설정·잠금·작업 기록 위치만 `~/.webd`(`WEBD_HOME`)로 바꿨습니다. `scripts/project.mjs`는 jbro-studio 프로젝트 대신 WebD 라이브러리 표지(`.webd-library`)를 찾습니다. kit를 고칠 때는 jbro-studio 쪽과 같이 맞춥니다.

## 내부 이름

숨김 속성 `data-webd-hidden`, 편집기가 미리보기에 넣는 `webd-*` 클래스·`WebdState`는 H2A와 같은 이름입니다. 두 도구의 편집기 코드를 맞춰 두려고 유지합니다.

편집기는 2026-12-22에 jbro-studio WebD Studio(main 2e7376a)로 덮어썼습니다. [출처와 차용 범위](sources.md)
