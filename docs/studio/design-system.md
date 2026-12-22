# 토큰·컴포넌트·레이아웃

[편집기 개발 안내](editor.md)에서 디자인 시스템 기능만 나눈 표입니다. 파일 읽기·저장과 CLI는 [라이브러리 문서](document.md)에 있습니다.

| 변경할 동작 | 처음 읽을 코드 | 관련 검사 |
|---|---|---|
| 스타일 탭 토큰 선택기 | [token-picker](../../skills/webd-library/ui/token-picker.mjs) | 공용 `tokens.test.mjs` |
| 토큰 밖 값·문서 토큰(찾기·바꾸기·허용·옮기기) | [hardcode-panel](../../skills/webd-library/ui/hardcode-panel.mjs) · [hardcode](../../skills/webd-library/ui/hardcode.mjs) | [tokens-lint](../../tests/tokens-lint.test.mjs) |
| 토큰 탭 칩·관리 화면(표·값 고치기·이름 바꾸기·지우기) | [token-panel](../../skills/webd-library/ui/token-panel.mjs) · [token-table](../../skills/webd-library/ui/token-table.mjs) · [token-edit](../../skills/webd-library/features/tokens/token-edit.mjs) | [tokens-edit](../../tests/tokens-edit.test.mjs) · [token-view-browser](../../tests/token-view-browser.test.mjs) |
| 라이브러리 토큰을 미리보기에 붙이기·저장 블록 | [token-block](../../skills/webd-library/features/tokens/token-block.mjs) · [token-sheet](../../skills/webd-library/ui/token-sheet.mjs) · [document-routes](../../skills/webd-library/server/document-routes.mjs) | [tokens-document](../../tests/tokens-document.test.mjs) |
| 토큰 뽑기 | [token-extract](../../skills/webd-library/ui/token-extract.mjs) · [extract-panel](../../skills/webd-library/ui/extract-panel.mjs) · 공용 `tools/tokens/extract.mjs` | [token-extract](../../tests/token-extract.test.mjs) |
| 컴포넌트 마스터·인스턴스·매트릭스 | [html-tree](../../skills/webd-library/ui/html-tree.mjs) · [components](../../skills/webd-library/ui/components.mjs) · [component-matrix](../../skills/webd-library/ui/component-matrix.mjs) | [components](../../tests/components.test.mjs) |
| 삽입 탭(카드·끌어 놓기·섹션 블록) | [component-panel](../../skills/webd-library/ui/component-panel.mjs) · [insert-drag](../../skills/webd-library/ui/insert-drag.mjs) · [insert-preview](../../skills/webd-library/ui/insert-preview.mjs) · [section-blocks](../../skills/webd-library/ui/section-blocks.mjs) | [insert-panel-browser](../../tests/insert-panel-browser.test.mjs) · [layout](../../tests/layout.test.mjs) |
| 레이아웃 편집·격자 트랙 | [layout-model](../../skills/webd-library/ui/layout-model.mjs) · [layout-section](../../skills/webd-library/ui/layout-section.mjs) | [layout](../../tests/layout.test.mjs) |
| 캔버스 크기·브레이크포인트·나란히 보기 | [canvas-view](../../skills/webd-library/ui/canvas-view.mjs) · [breakpoint-bar](../../skills/webd-library/ui/breakpoint-bar.mjs) · [responsive-frames](../../skills/webd-library/ui/responsive-frames.mjs) | [responsive](../../tests/responsive.test.mjs) · [responsive-browser](../../tests/responsive-browser.test.mjs) |
