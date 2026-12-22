# 편집기와 검토

[편집기](../../skills/webd-library/features/editor/README.md)의 [초기화](../../skills/webd-library/ui/editor-app.mjs)에서 변경한 동작의 모듈로 이동합니다. 화면을 고칠 때는 [공용 디자인 안내](../../skills/webd-library/vendor/studio/ui/kit/DESIGN.md)와 [디자인 검사](../../tests/design-system.test.mjs)도 확인합니다.

| 변경할 동작 | 처음 읽을 코드 | 관련 검사 |
|---|---|---|
| 스타일 탭 시각 섹션(출처 점·토큰 칩·간격 상자·인스턴스 머리 줄) | [style-sections](../../skills/webd-library/ui/style-sections.mjs) · [style-props](../../skills/webd-library/ui/style-props.mjs) · [layout-section](../../skills/webd-library/ui/layout-section.mjs) | [style-sections](../../tests/style-sections.test.mjs) |
| CSS 원문과 선언 편집 | [css-model](../../skills/webd-library/ui/css-model.mjs) · [style-panel](../../skills/webd-library/ui/style-panel.mjs) | [editor](../../tests/editor.test.mjs) |
| 스타일 탭의 색 고르기 | [color-swatches](../../skills/webd-library/ui/color-swatches.mjs) · [css-color](../../skills/webd-library/ui/css-color.mjs) · [공용 색 선택기](../../skills/webd-library/vendor/studio/ui/kit/color-picker.mjs) | [color-swatches](../../tests/color-swatches.test.mjs) |
| 계층 선택·경로·표시 갱신 | [hierarchy-tree](../../skills/webd-library/ui/hierarchy-tree.mjs) | [marquee-browser](../../tests/marquee-browser.test.mjs) |
| 계층 이동·복제·삭제 | [hierarchy-commands](../../skills/webd-library/ui/hierarchy-commands.mjs) · [structure](../../skills/webd-library/ui/structure.mjs) | [structure](../../tests/structure.test.mjs) |
| 계층에서 끌어 옮기기 | [hierarchy-move](../../skills/webd-library/ui/hierarchy-move.mjs) · [tidy-dom](../../skills/webd-library/ui/tidy-dom.mjs) · [공용 줄 끌기](../../skills/webd-library/vendor/studio/ui/kit/tree-drag.mjs) | [tree-drag](../../tests/tree-drag.test.mjs) |
| 포인터 입력과 영역 선택 | [preview-input](../../skills/webd-library/ui/preview-input.mjs) · [canvas-view](../../skills/webd-library/ui/canvas-view.mjs) · [canvas-marquee](../../skills/webd-library/ui/canvas-marquee.mjs) | [preview-input](../../tests/preview-input.test.mjs) · [marquee-browser](../../tests/marquee-browser.test.mjs) |
| 요소 이동·크기 조절·정렬 | [element-move](../../skills/webd-library/ui/element-move.mjs) · [align-row](../../skills/webd-library/ui/align-row.mjs) · [element-resize](../../skills/webd-library/ui/element-resize.mjs) · [element-css](../../skills/webd-library/ui/element-css.mjs) · [canvas-marquee](../../skills/webd-library/ui/canvas-marquee.mjs) | [element-move](../../tests/element-move.test.mjs) |
| 타임라인 끌기 | [timeline](../../skills/webd-library/ui/timeline.mjs) · [공용 끌기](../../skills/webd-library/vendor/studio/ui/kit/pointer-drag.mjs) | [drag-browser](../../tests/drag-browser.test.mjs) |
| 타임라인 상태와 프레임 | [timeline](../../skills/webd-library/ui/timeline.mjs) · [states](../../skills/webd-library/ui/states.mjs) · [anim](../../skills/webd-library/ui/anim.mjs) | [states](../../tests/states.test.mjs) · [anim](../../tests/anim.test.mjs) |
| 코멘트·버전과 대상 연결 | [review](../../skills/webd-library/features/comments/review.mjs) · [review-panel](../../skills/webd-library/ui/review-panel.mjs) · [comment-popup](../../skills/webd-library/ui/comment-popup.mjs) · [review-targets](../../skills/webd-library/ui/review-targets.mjs) | [review](../../tests/review.test.mjs) · [review-browser](../../tests/review-browser.test.mjs) · [comment-popup-browser](../../tests/comment-popup-browser.test.mjs) |
| 코멘트 AI 연결(Claude 채널) | [agent-hub](../../skills/webd-library/scripts/agent-hub.mjs) · [channel-server](../../skills/webd-library/scripts/channel-server.mjs) | [comment-agent](../../tests/comment-agent.test.mjs) |
| 지침과 복원 | [guidelines](../../skills/webd-library/features/guidelines/guidelines.mjs) · [guidelines-panel](../../skills/webd-library/ui/guidelines-panel.mjs) | [guidelines](../../tests/guidelines.test.mjs) · [guidelines-browser](../../tests/guidelines-browser.test.mjs) |
| 패널 배치와 도킹 | [dock-panels](../../skills/webd-library/ui/dock-panels.mjs) | [dock-layout](../../tests/dock-layout.test.mjs) · [dock-browser](../../tests/dock-browser.test.mjs) |

CSS 선언만 바꿀 때는 `node --test --test-name-pattern=setDecl tests/editor.test.mjs`처럼 관련 사례를 고릅니다. 저장은 [라이브러리 문서](document.md)로 이어집니다.
