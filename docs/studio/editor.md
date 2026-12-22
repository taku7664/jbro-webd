# 편집기와 검토

[편집기](../features/editor/README.md)의 [초기화](../ui/editor-app.mjs)에서 변경한 동작의 모듈로 이동합니다. 화면을 고칠 때는 [공용 디자인 안내](../../studio/ui/kit/DESIGN.md)와 [디자인 검사](../tests/design-system.test.mjs)도 확인합니다.

| 변경할 동작 | 처음 읽을 코드 | 관련 검사 |
|---|---|---|
| 스타일 탭 시각 섹션(출처 점·토큰 칩·간격 상자·인스턴스 머리 줄) | [style-sections](../ui/style-sections.mjs) · [style-props](../ui/style-props.mjs) · [layout-section](../ui/layout-section.mjs) | [style-sections](../tests/style-sections.test.mjs) |
| CSS 원문과 선언 편집 | [css-model](../ui/css-model.mjs) · [style-panel](../ui/style-panel.mjs) | [editor](../tests/editor.test.mjs) |
| 스타일 탭의 색 고르기 | [color-swatches](../ui/color-swatches.mjs) · [css-color](../ui/css-color.mjs) · [공용 색 선택기](../../studio/ui/kit/color-picker.mjs) | [color-swatches](../tests/color-swatches.test.mjs) |
| 계층 선택·경로·표시 갱신 | [hierarchy-tree](../ui/hierarchy-tree.mjs) | [marquee-browser](../tests/marquee-browser.test.mjs) |
| 계층 이동·복제·삭제 | [hierarchy-commands](../ui/hierarchy-commands.mjs) · [structure](../ui/structure.mjs) | [structure](../tests/structure.test.mjs) |
| 계층에서 끌어 옮기기 | [hierarchy-move](../ui/hierarchy-move.mjs) · [tidy-dom](../ui/tidy-dom.mjs) · [공용 줄 끌기](../../studio/ui/kit/tree-drag.mjs) | [tree-drag](../tests/tree-drag.test.mjs) |
| 포인터 입력과 영역 선택 | [preview-input](../ui/preview-input.mjs) · [canvas-view](../ui/canvas-view.mjs) · [canvas-marquee](../ui/canvas-marquee.mjs) | [preview-input](../tests/preview-input.test.mjs) · [marquee-browser](../tests/marquee-browser.test.mjs) |
| 요소 이동·크기 조절·정렬 | [element-move](../ui/element-move.mjs) · [align-row](../ui/align-row.mjs) · [element-resize](../ui/element-resize.mjs) · [element-css](../ui/element-css.mjs) · [canvas-marquee](../ui/canvas-marquee.mjs) | [element-move](../tests/element-move.test.mjs) |
| 타임라인 끌기 | [timeline](../ui/timeline.mjs) · [공용 끌기](../../studio/ui/kit/pointer-drag.mjs) | [drag-browser](../tests/drag-browser.test.mjs) |
| 타임라인 상태와 프레임 | [timeline](../ui/timeline.mjs) · [states](../ui/states.mjs) · [anim](../ui/anim.mjs) | [states](../tests/states.test.mjs) · [anim](../tests/anim.test.mjs) |
| 코멘트·버전과 대상 연결 | [review](../features/comments/review.mjs) · [review-panel](../ui/review-panel.mjs) · [review-targets](../ui/review-targets.mjs) | [review](../tests/review.test.mjs) · [review-browser](../tests/review-browser.test.mjs) |
| 지침과 복원 | [guidelines](../features/guidelines/guidelines.mjs) · [guidelines-panel](../ui/guidelines-panel.mjs) | [guidelines](../tests/guidelines.test.mjs) · [guidelines-browser](../tests/guidelines-browser.test.mjs) |
| 패널 배치와 도킹 | [dock-panels](../ui/dock-panels.mjs) | [dock-layout](../tests/dock-layout.test.mjs) · [dock-browser](../tests/dock-browser.test.mjs) |

CSS 선언만 바꿀 때는 `node --test --test-name-pattern=setDecl tests/editor.test.mjs`처럼 관련 사례를 고릅니다. 저장은 [프로젝트 문서](document.md)로 이어집니다.
