# 목록·패널·설정·단축키

해당 상황의 ‘쓰는 것’ 열에서 공용 부품을 고릅니다.

| 상황 | 쓰는 것 | 쓰지 않는 것 |
|---|---|---|
| 누르고 끌기(손잡이·붓·범위·값 끌기) | `pointerDrag(요소, { start, move, end, cancel }, { signal })` (`pointer-drag.mjs`). `start`가 끄는 동안의 상태를 돌려주고, 다시 여는 창은 `signal`로 뗀다 | `setPointerCapture`·pointermove·pointerup·pointercancel·포인터 번호 비교를 도구마다 다시 쓰기 |
| 이미지 썸네일 | `imageThumb(주소, 설명)` → `.ui-thumb.ui-checkerboard` | 썸네일 틀·스켈레톤을 도구마다 조립하기 |
| 덜 중요한 내용 접어 두기(이전 대화·검사 끝난 항목) | `details.ui-disclosure` | 도구마다 요약 줄 모양 정하기 |
| 목록의 항목 하나(누르면 열림) | `button.ui-card`, 촘촘한 목록은 `.ui-card.ui-card-compact`, 도구는 `.ui-card-icon`, 작업물은 `.ui-card-preview`를 카드 안에 배치 | 테두리 버튼을 새로 그리기 |
| 부모·자식 계층 | `tree.mjs`의 `bindTree(root)`와 `treeNode(options)`. `node.attach(items)`로 하위 그룹을 붙이고 `node.setExpanded(open)`으로 펼칩니다. `.ui-tree`가 들여쓰기·연결선·방향키 이동을 맡습니다. 끌어서 옮기려면 `bindTreeDrag(root, {sources, canDrop, drop})`(`tree-drag.mjs`)를 더합니다. | 도구마다 연결선과 펼침 동작을 다시 구현하기 |
| 트리·계층·레이어의 줄(버튼 하나) | `button.ui-tree-item`(들여쓰기는 줄의 padding-left를 깊이 × space-5로) | 투명 버튼에 hover 배경 직접 칠하기 |
| 트리 줄에 펼침·옆 아이콘이 함께 있음 | `div.ui-tree-row` 안에 `button.ui-tree-toggle` + `button.ui-tree-item` + 아이콘 버튼. 고른 줄은 `aria-selected="true"`(줄 또는 부모 treeitem)나 `.is-selected`, 지금 다루는 하나는 `.is-current` | 도구마다 고른 줄 색·hover·펼침 버튼을 따로 칠하기, 고른 줄 글자를 굵게 |
| 글자처럼 보이는 보조 이동 | `button.ui-link` | 밑줄 친 투명 버튼 새로 그리기 |
| 패널 위 제목 줄 | `.ui-panel-head` | 도구 전용 머리글 |
| 개수·상태 표시 | `.ui-badge` | 도구 전용 숫자 칩 |
| 투명 배경 | `.ui-checkerboard`(`.ui-checkerboard-fine`은 8px 칸), CSS에서는 `background: var(--checkerboard)` | `repeating-conic-gradient` 직접 쓰기 |
| 표면 상자 | `.ui-surface` | 테두리+모서리+배경 직접 조합 |
| 작업 영역 패널 | 도킹 화면은 `createDockWorkspace`가 묶음마다 카드를 그립니다. 도킹이 없는 화면은 바닥 `.ui-workspace` 위에 `.ui-pane-card` | 패널마다 테두리·그림자·모서리 직접 조합, 자리마다 다른 꾸밈 |
| 화면 읽기 프로그램에만 보일 글 | `.ui-sr-only` | 도구마다 만든 `.sr` |
| 끌어서 옮기기 | 목록 순서는 `makeSortable(항목, { group, id, label, move, drop })`(`sortable.mjs`, ↑/↓ 포함), 탭·패널은 `attachDragHandle` → `.ui-drag-surface` + `.ui-drag-handle` | 도구마다 만든 손잡이와 drag 처리 |
| 패널 배치·도킹 | `createDockWorkspace` | |
| 테마 고르기 / API 키 | `createThemePicker` / `createKeyManager`, 설정 창 안에서는 `themeChoices()` / `keyList()` | 도구 전용 설정 창 |
| 설정 창과 분류 | `openSettings()` → `.ui-settings` + 왼쪽 `.ui-settings-nav` | 대화상자 위쪽 가로 탭, 분류마다 따로 뜨는 창 |
| 단축키 목록 | `showShortcutHelp` | |
| 화면 전체 단축키 | `bindShortcuts([{ keys: "Mod+S", run }])`, 글 입력칸인지는 `editingField(대상)` (`shortcuts.mjs`) | keydown마다 수식 키·입력칸·대화상자 조건을 다시 쓰기, 입력칸 판별에 `typing()` 쓰기(확정 안 된 글자 판별이라 빈 칸을 놓침) |
| 저장 상태와 저장 안 한 편집 | 상태 글자 `saveStatus(자리)` → `.ui-save-state`, 창 닫기 경고 `guardUnload(편집 있음)`, 버릴지 묻기 `confirmDiscard()` (`unsaved.mjs`) | 도구마다 다른 문구·색의 상태 글자, `beforeunload` 직접 달기, 버리기 확인 창을 매번 조립하기 |
| 화면 설정·임시 사본 기억 | `readStored(키, 기본값, { session, text })`·`writeStored(키, 값)` (`storage.mjs`) | `localStorage`를 직접 부르고 도구마다 try/catch |
| 실행 취소·다시 실행 | 단축키는 `bindShortcuts(historyShortcuts({ undo, redo }))` (`shortcuts.mjs`). `history.mjs`: 단축키 판정 `historyKey`, 기록 `createHistory`(상태 칸)·`editHistory`(명령 칸, 제스처 묶기·저장 시점), 대화상자 초안 `dialogHistory`(버튼은 도구가 넘김, 다시 여는 창은 세션 `signal`을 넘김) | 도구마다 만든 기록 배열·한도·Ctrl+Z 판정 |
