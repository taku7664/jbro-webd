# WebD 설치와 실행 경로

[WebD 개발 안내](README.md) · [설치와 실행](../README.md#설치) · [플러그인 경계](../../../docs/contributing/plugins.md)

| 작업 | 처음 읽을 코드 | 확인 방법 |
|---|---|---|
| 등록과 호출 | [Codex](../plugin.json) · [Claude Code](../.claude-plugin/plugin.json) · [셸](../studio.json) | 두 플러그인이 같은 [도구 안내](../README.md)로 이어지고 셸의 `cli`·`entry`가 아래 진입점을 가리키는지 확인합니다. |
| 명령 분기와 JSON | [library.mjs](../scripts/library.mjs) · [공통 인자](../scripts/cli-common.mjs) | [CLI 결과와 종료 코드](../tests/cli-json.test.mjs) |
| Electron 프로젝트 홈·시작 파일 | [Windows 진입점](../scripts/library.mjs) · [프로젝트 문서](document.md) | [홈·생성·재실행](../tests/document-electron.test.mjs) |
| 셸에서 파일 열기와 썸네일 | [studio-entry.mjs](../scripts/studio-entry.mjs) | [파일 대상](../tests/document.test.mjs) · [썸네일](../tests/thumbnail.test.mjs) |
| 셸 모듈 찾기 | [studio-link.mjs](../scripts/studio-link.mjs) | [셸이 없는 환경](../tests/no-studio.test.mjs) |
| 편집기 서버 | [editor-server.mjs](../scripts/editor-server.mjs) | [서버 요청과 저장 충돌](../tests/editor.test.mjs) |

Windows [바로가기](../webd-studio.cmd)와 [Claude 명령](../commands/studio.md)은 같은 CLI를 호출합니다. 설치된 WebD는 실행 중에 셸의 UI와 이미지 도구를 찾습니다. 문서를 읽고 쓰는 일부터 셸이 필요하며, 셸이 없으면 설치 방법을 알리고 종료 코드 2로 끝납니다.

기능별 실행 코드는 `features/`, 화면은 `ui/`, HTTP 처리는 `server/`, 명령과 진입점은 `scripts/`에 둡니다.

## 내부 이름

숨김 속성 `data-webd-hidden`, 편집기가 미리보기에 넣는 `webd-*` 클래스·`WebdState`는 H2A와 같은 이름입니다. 두 도구의 편집기 코드를 맞춰 두려고 유지합니다.

WebD Studio는 2026-12-21에 H2A Studio를 복제해 만들었습니다. [출처와 차용 범위](sources.md)
