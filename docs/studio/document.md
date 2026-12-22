# 라이브러리 문서의 변환과 저장

[사용 안내](../../skills/webd-library/features/document/README.md) · [홈 서버와 가상 폴더](development.md)

| 변경할 동작 | 처음 읽을 코드 | 관련 검사 |
|---|---|---|
| HTML과 상대 경로 자료 포함, 문서 형식 검사 | [document-format](../../skills/webd-library/features/document/document-format.mjs) | [document](../../tests/document.test.mjs) |
| 임시 사본, 첫 저장, 다른 이름, 해시 충돌 | [document-session](../../skills/webd-library/features/document/document-session.mjs) · [document-routes](../../skills/webd-library/server/document-routes.mjs) | [document](../../tests/document.test.mjs) |
| 파일 조회·변환·추출·출력 명령 | [document-cli](../../skills/webd-library/scripts/document-cli.mjs) · [output-cli](../../skills/webd-library/scripts/output-cli.mjs) | [document](../../tests/document.test.mjs) |
| 보관함·다른 라이브러리에서 가져오기 | [import-presets](../../skills/webd-library/features/import/import-presets.mjs) · [보관함 읽기](../../skills/webd-library/features/import/library-entries.mjs) · [import-cli](../../skills/webd-library/scripts/import-cli.mjs) · [스크립트 화면 굳히기](../../skills/webd-library/vendor/studio/tools/browser/freeze.mjs) | [import](../../tests/import.test.mjs) |
| HTML·메타데이터·이전 버전을 작업 사본에 쓰기 | [document-store](../../skills/webd-library/features/document/document-store.mjs) · [version-time](../../skills/webd-library/ui/version-time.mjs) | [document-store](../../tests/document-store.test.mjs) · [shared-rules](../../tests/shared-rules.test.mjs) |
| 디자인 토큰(`tokens`) | [project-tokens](../../skills/webd-library/features/tokens/project-tokens.mjs) · [tokens-cli](../../skills/webd-library/scripts/tokens-cli.mjs) · [공용 해석](../../skills/webd-library/vendor/studio/tools/tokens/) | [tokens-cli](../../tests/tokens-cli.test.mjs) |
| 컴포넌트 마스터 모으기·만들기, 섹션 블록 명령 | [project-components](../../skills/webd-library/features/components/project-components.mjs) · [components-cli](../../skills/webd-library/scripts/components-cli.mjs) · [blocks-cli](../../skills/webd-library/scripts/blocks-cli.mjs) | [components](../../tests/components.test.mjs) · [layout](../../tests/layout.test.mjs) |
| 디자인 시스템 출력 | [system-output](../../skills/webd-library/features/system/system-output.mjs) · [system-cli](../../skills/webd-library/scripts/system-cli.mjs) · [system-message](../../skills/webd-library/ui/system-message.mjs) · 공용 `tools/tokens/outputs.mjs` | [system](../../tests/system.test.mjs) |
| 폴더에서 찾기와 거르기(`list`) | [document-list](../../skills/webd-library/features/document/document-list.mjs) | [document-list](../../tests/document-list.test.mjs) |
| 라이브러리 위치(문서는 바로 아래) | [project-settings](../../skills/webd-library/features/document/project-settings.mjs) | [import](../../tests/import.test.mjs) |
| 열린 문서를 밖에서 고쳤을 때 | [document-session](../../skills/webd-library/features/document/document-session.mjs) · [document-editor](../../skills/webd-library/ui/document-editor.mjs) | [outside-change-browser](../../tests/outside-change-browser.test.mjs) |

## 어떤 검사를 고를지

- 변환만 바꾸면 저장소 루트에서 `node --test --test-name-pattern="CLI로 HTML과 그림" tests/document.test.mjs`로 원본 없이 사본을 읽고 추출하는 사례를 확인합니다. 첫 저장과 충돌은 `첫 저장은`으로 선택합니다.
- 저장은 별도 작업 사본에 준비합니다. 실패하면 편집 중인 사본과 초안이 유지되어야 합니다. 임시 HTML의 초안은 라이브러리에 남기지 않습니다.
- 홈에서 문서 이름을 바꾸거나 지우면 그 문서의 편집기 세션을 닫습니다. 예전 경로에 다시 저장하지 않게 합니다.
