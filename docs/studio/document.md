# 프로젝트 문서의 변환과 저장

[셸 등록 정보](../studio.json)의 `opens`는 기존 파일을 열고 `creates`는 HTML에서 새 파일을 만듭니다. [사용 안내](../features/document/README.md)

| 변경할 동작 | 처음 읽을 코드 | 관련 검사 |
|---|---|---|
| HTML과 상대 경로 자료 포함, 문서 형식 검사 | [document-format](../features/document/document-format.mjs) | [document](../tests/document.test.mjs) |
| 임시 사본, 첫 저장, 다른 이름, 해시 충돌 | [document-session](../features/document/document-session.mjs) · [document-routes](../server/document-routes.mjs) | [document](../tests/document.test.mjs) |
| 파일 조회·변환·추출·출력 명령 | [document-cli](../scripts/document-cli.mjs) · [output-cli](../scripts/output-cli.mjs) | [document](../tests/document.test.mjs) |
| 보관함·다른 프로젝트에서 가져오기 | [import-presets](../features/import/import-presets.mjs) · [보관함 읽기](../features/import/library-entries.mjs) · [import-cli](../scripts/import-cli.mjs) · [스크립트 화면 굳히기](../../studio/tools/browser/freeze.mjs) | [import](../tests/import.test.mjs) · [freeze-browser](../../studio/tests/freeze-browser.test.mjs) |
| 가져오기 창과 요청(`studio.json`의 `imports`) | [import-dialog](../../studio/ui/import-dialog.mjs) · [server](../../studio/scripts/server.mjs) | [cli-server](../../studio/tests/cli-server.test.mjs) |
| HTML·메타데이터·이전 버전을 작업 사본에 쓰기 | [document-store](../features/document/document-store.mjs) · [version-time](../ui/version-time.mjs) | [document-store](../tests/document-store.test.mjs) · [shared-rules](../tests/shared-rules.test.mjs) |
| 프로젝트 디자인 토큰(`tokens`) | [project-tokens](../features/tokens/project-tokens.mjs) · [tokens-cli](../scripts/tokens-cli.mjs) · [공용 해석](../../studio/tools/tokens/README.md) | [tokens-cli](../tests/tokens-cli.test.mjs) · [공용 tokens](../../studio/tests/tokens.test.mjs) |
| 컴포넌트 마스터 모으기·만들기, 섹션 블록 명령 | [project-components](../features/components/project-components.mjs) · [components-cli](../scripts/components-cli.mjs) · [blocks-cli](../scripts/blocks-cli.mjs) | [components](../tests/components.test.mjs) · [layout](../tests/layout.test.mjs) |
| 디자인 시스템 출력 | [system-output](../features/system/system-output.mjs) · [system-cli](../scripts/system-cli.mjs) · [system-message](../ui/system-message.mjs) · 공용 `tools/tokens/outputs.mjs` | [system](../tests/system.test.mjs) |
| 폴더에서 찾기와 거르기(`list`) | [document-list](../features/document/document-list.mjs) | [document-list](../tests/document-list.test.mjs) |
| 프로젝트 안 WebD 폴더 | [project-settings](../features/document/project-settings.mjs) | [import](../tests/import.test.mjs) |
| 열린 문서를 밖에서 고쳤을 때 | [document-session](../features/document/document-session.mjs) · [document-editor](../ui/document-editor.mjs) | [outside-change-browser](../tests/outside-change-browser.test.mjs) |
| 저장한 문서로 탭 전환과 재시도 | [document-editor](../ui/document-editor.mjs) · [editor-app](../ui/editor-app.mjs) | [document-browser](../tests/document-browser.test.mjs) |

## Electron에서 확인하기

[등록 정보](../studio.json)의 `fileOnly`와 `creates`를 [셸](../../studio/ui/app.mjs)에서 확인합니다. [파일 연결](../../studio/scripts/file-associations.mjs)은 [Windows 경로 검사](../../studio/tests/file-open.test.mjs), 빈 파일과 외부 원본 위치는 [파일 작업 검사](../../studio/tests/file-ops.test.mjs)에서 해당 사례를 고릅니다.

[Electron 회귀 검사](../tests/document-electron.test.mjs)는 설치된 Windows 런타임으로 임시 프로젝트의 빈 문서 생성과 재실행을 확인합니다. `desktop webd-studio`로 프로젝트 홈을 열고 실제 프로젝트를 선택합니다. 빈 문서 만들기, 트리의 HTML 편집, 저장, 앱에서 다시 열기를 확인합니다. 원본 HTML을 보존하고, 문서 탭이 하나이며 트리의 선택과 편집 결과가 맞아야 합니다.

## 어떤 검사를 고를지

- 변환만 바꾸면 WebD 폴더에서 `node --test --test-name-pattern="CLI로 HTML과 그림" tests/document.test.mjs`로 원본 없이 사본을 읽고 추출하는 사례를 확인합니다. 첫 저장과 충돌은 `첫 저장은`으로 선택합니다.
- 저장은 별도 작업 사본에 준비합니다. 실패하면 편집 중인 사본과 초안이 유지되어야 합니다. 임시 HTML의 초안은 프로젝트에 남기지 않습니다.
- 저장 뒤에는 [셸의 탭 전환](../../studio/ui/app.mjs)이 새 프레임의 `jbro-studio:document-ready`와 세션을 확인한 뒤 이전 탭을 정리합니다. 이 경로를 바꾸면 브라우저에서 열기 실패, 다시 열기, 다른 이름으로 저장을 확인합니다.
