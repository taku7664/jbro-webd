# 목록·조작·편집 API

[선택표](../DESIGN.md)에서 조작을 고른 뒤 해당 모듈을 확인합니다.

| 모듈 | 공개 이름 | 언제 쓰고 무엇을 확인하는가 |
|---|---|---|
| [form-fields.mjs](../form-fields.mjs) | `field`, `numberInput`, `numericInput`, `propertyRow`, `rangeInput`, `searchField`, `selectInput` | 일반 폼은 field, 편집 속성은 propertyRow로 만듭니다. 숫자 경계와 포커스 이탈, 폭이 좁을 때 입력란을 확인합니다. |
| [tree.mjs](../tree.mjs) | `arrangeTree`, `bindTree`, `treeNode` | 계층은 루트에 한 번 바인딩합니다. 자식을 접은 뒤 키보드로 숨은 행에 진입하지 않아야 합니다. |
| [check-groups.mjs](../check-groups.mjs) | `checkGroups`, `syncCheckAll` | 접는 다중 선택과 전체 선택 상태를 다룹니다. 처음 상태는 `checked`, 모든 분류를 한꺼번에 고르는 줄은 `allLabel`로 정합니다. 현재 범위의 선택 수와 전체 수를 넘기고 빈 목록·일부·전체 상태를 확인합니다. values()가 반환하는 분류별 인덱스와 체크 수를 대조합니다. |
| [animation.mjs](../animation.mjs) | `playButton`, `animationGrid`, `animationRuler`, `animationTrack`, `animationFilmstrip`, `playhead` | animation.css와 함께 씁니다. 위치를 옮기면 헤드와 시간 눈금이 맞고 버튼 이름이 재생 상태와 일치해야 합니다. |
| [history.mjs](../history.mjs) | `createHistory`, `currentGesture`, `dialogHistory`, `editHistory`, `historyKey`, `typing` | 상태·명령·초안 기록을 구분합니다. 숫자 편집과 캔버스 단축키가 서로 침범하지 않아야 합니다. |
| [studio-ui.mjs](../studio-ui.mjs) | `studioElement`, `studioIconButton`, `attachDragHandle`, `addSearchClear`, `stepControlFocus`, `radioChoiceGroup`, `showShortcutHelp`, `emptyState`, `menuPanel`, `menuItem`, `tidyMenuItems`, `renderMenu`, `openStudioPopup`, `openMenu` | DOM 구성과 기본 조작입니다. 메뉴는 항목 배열을 `openMenu`로 띄우고, 빈 상태는 `emptyState`로 만듭니다. 아이콘 이름, 검색 지우기, 하위 메뉴 열고 닫기, 메뉴를 닫은 뒤 포커스를 확인합니다. |
| [context-menu.mjs](../context-menu.mjs) | `bindContextMenu`, `composeMenu`, `extendMenu` | 오른쪽 클릭 메뉴를 요소에 붙이고, 기본 항목에 그 자리 옵션과 등록된 추가를 차례로 적용합니다. 빈 메뉴는 열지 않는지, 키보드로 열고 닫은 뒤 포커스, 추가 하나가 실패해도 메뉴가 열리는지 확인합니다. |
| [studio-controls.mjs](../studio-controls.mjs) | `composer`, `extraActions`, `fillChip`, `moreMenuButton`, `segments`, `stepper`, `switchButton` | 모드 선택과 즉시 적용을 구분합니다. 선택 상태와 접근성 속성이 함께 바뀌는지 확인합니다. |
| [format.mjs](../format.mjs) | `formatTime`, `timeElement`, `formatCount` | 날짜·시각을 `short`(월 일 시:분)·`date`(월 일)·`full`(요일·초까지) 중 하나로 씁니다. 개수는 천 단위 쉼표로 씁니다. 올해가 아니면 연도가 붙는지, 잘못된 값이 빈 글자인지 확인합니다. |
| [file-drop.mjs](../file-drop.mjs) | `IMAGE_TYPES`, `acceptedFiles`, `imageFiles`, `filePicker`, `acceptFiles`, `dropZone`, `imageThumb`, `saveBlob` | 파일 선택·끌어 놓기·붙여넣기를 같은 accept 규칙으로 받고, 만든 파일을 내려받게 합니다. 같은 파일을 다시 고를 수 있는지, 맞지 않는 파일을 알리는지, 입력칸의 붙여넣기를 건드리지 않는지, 다시 여는 창은 signal로 받기를 멈추는지 확인합니다. |
| [sortable.mjs](../sortable.mjs) | `makeSortable` | 같은 group끼리만 끌어 옮기고 손잡이에서 ↑/↓로 한 칸씩 옮깁니다. 다른 목록에 놓아도 바뀌지 않는지 확인합니다. |
| [zoom.mjs](../zoom.mjs) | `ZOOM_STEPS`, `clampZoom`, `stepZoom`, `fitZoom`, `zoomAround`, `wheelZoom`, `zoomControl`, `zoomView` | 배율 계산과 배율 조절 컨트롤, 그리고 둘을 묶은 그림 칸입니다. 단계 끝에서 −/+가 꺼지는지, 맞춤 상태가 버튼에 보이는지, 칸 크기가 바뀌면 맞춤이 다시 계산되는지, Ctrl+휠 확대에서 커서 아래 점이 그대로인지 확인합니다. |
| [pointer-drag.mjs](../pointer-drag.mjs) | `pointerDrag` | 누르기·끌기·떼기를 포인터 하나로 묶습니다. 요소 밖으로 나가도 움직임을 받는지, 두 번째 손가락을 무시하는지, 포인터를 잃으면 cancel이 불리는지, signal을 끊으면 끄는 중인 동작도 취소되는지 확인합니다. |
| [snap-lines.mjs](../snap-lines.mjs) | `alignBoxes`, `boxLines`, `distributeBoxes`, `snapToBoxes`, `unionBox` | 맞춤·간격 계산. 놓으면 선이 사라져야 합니다. |
| [shortcuts.mjs](../shortcuts.mjs) | `bindShortcuts`, `editingField`, `historyShortcuts`, `matchShortcut`, `shortcutText` | 화면 전체 단축키를 조합 표기로 등록합니다. 되돌리기는 Mod+Z, 다시 하기는 Mod+Shift+Z·Mod+Y입니다. 글 입력칸·목록 상자에서 글자 하나 단축키가 꺼지는지, 대화상자가 열려 있을 때와 한글 조합 중에 실행되지 않는지 확인합니다. |
| [unsaved.mjs](../unsaved.mjs) | `confirmDiscard`, `deferredWrite`, `guardUnload`, `reportDocumentState`, `saveStateText`, `saveStatus` | 저장 상태 글자와 저장 안 한 편집 처리입니다. 저장 중·저장 안 됨·저장됨이 같은 문구로 보이는지, 편집이 있을 때만 창 닫기 경고가 뜨는지 확인합니다. 탭에 상태가 전달되고 저장 전에는 예약한 설정 쓰기가 끝나야 합니다. |
| [storage.mjs](../storage.mjs) | `readStored`, `writeStored` | 브라우저 저장소에 화면 설정과 임시 사본을 둡니다. 저장소가 막히거나 값이 깨져도 기본값으로 열리는지, 저장하지 못했을 때 false를 받아 알리는지 확인합니다. |
