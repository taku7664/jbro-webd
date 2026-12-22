# 탭·도킹·설정 API

[선택표](../DESIGN.md)에서 조작을 고른 뒤 해당 모듈을 확인합니다.

| 모듈 | 공개 이름 | 언제 쓰고 무엇을 확인하는가 |
|---|---|---|
| [studio-tabs.mjs](../studio-tabs.mjs) | `setupTabStrip` | 같은 자리의 패널을 전환합니다. menu 옵션으로 탭 오른쪽 클릭 메뉴를 붙입니다. 키 이동과 선택한 탭의 내용이 일치해야 합니다. |
| [menubar.mjs](../menubar.mjs) | `createMenubar` | 문서 수준 명령을 배치합니다. 키보드 탐색, 비활성 명령, Esc를 확인합니다. |
| [hosted-menus.mjs](../hosted-menus.mjs) | `createMenuHost`, `mergeMenus`, `offerMenus`, `serializeMenus` | 문서 탭 안 도구 메뉴를 통합 화면 메뉴 바 하나로 합칩니다. 같은 이름 메뉴·항목이 한 번만 보이는지, 통합 화면 메뉴에서 고른 명령이 도구에서 실행되는지, 통합 화면이 없으면 도구가 자기 메뉴 버튼을 쓰는지 확인합니다. |
| [feedback.mjs](../feedback.mjs) | `openDialog`, `confirmDialog`, `alertDialog`, `toast`, `hideToast`, `copyText`, `writeClipboard` | 확인·오류·일시 알림을 구분합니다. 실패 후 입력 유지와 재시도를 확인합니다. |
| [loading.mjs](../loading.mjs) | `progressBar`, `showLoading`, `showSkeleton` | 영역 대기와 미리보기 대기, 진행률을 아는 작업을 구분합니다. 완료·실패·취소 모두 표시를 정리하고, 진행 막대는 전체 단계를 모르면 값 없이 보입니다. |
| [dock-workspace.mjs](../dock-workspace.mjs) | `createDockWorkspace` | 작업 영역에 도킹을 붙입니다. 패널 탭 오른쪽 클릭 메뉴(`dock-tab`)는 tabMenu로 고칩니다. `dispose()`는 도킹을 걷고 작업 영역을 처음 모양으로 돌립니다. 이동과 복원 후 캔버스 크기와 편집 상태를 확인합니다. |
| [dock-layout.mjs](../dock-layout.mjs) | `addMissingPanels`, `allGroups`, `clamp`, `fitBox`, `group`, `groups`, `moveGroup`, `movePanel`, `removeGroup`, `split`, `validLayout`, `workspaceEdge` | 도킹 배치 계산에 씁니다. 저장된 배치에 패널이 추가되거나 창이 좁아져도 접근 가능해야 합니다. |
| [color-picker.mjs](../color-picker.mjs) | `colorPicker`, `hexToRgb`, `hsvToRgb`, `rgbToHex`, `rgbToHsv` | 붓 색처럼 색 하나를 고릅니다. `alpha`를 주면 불투명도 막대가 나오고 `change`의 둘째 값으로 받습니다. 무채색(흰색·검은색)을 골라도 색상 막대가 제자리에 남는지, 16진 입력이 틀리면 이전 색으로 돌아가는지, 키보드 화살표로 채도·명도가 바뀌는지, 밖에서 `set`으로 바꾸면 `change`가 불리지 않는지 확인합니다. |
| [icons.mjs](../icons.mjs) | `ICON_NAMES`, `fileIconName`, `icon`, `iconSvg` | 등록된 아이콘을 사용합니다. 파일 종류는 fileIconName이 확장자로 고르고 모르는 형식은 file입니다. 이름 오탈자와 밝은·어두운 배경에서의 식별을 확인합니다. |
| [project-tree.mjs](../project-tree.mjs) | `createProjectTree` | 프로젝트 폴더를 실제 파일 그대로 보입니다. 폴더를 펼칠 때 읽는지, 검색을 지우면 펼침과 고른 파일이 돌아오는지, 늦게 온 검색 결과가 새 결과를 덮지 않는지 확인합니다. `move`를 주면 줄을 폴더로 끌어 옮기며, 접힌 폴더에 머물면 펼쳐지고 자기 안이나 지금 폴더에는 놓이지 않아야 합니다. |
| [file-drag.mjs](../file-drag.mjs) | `bindFileDrag`, `isInside`, `parentOf` | 프로젝트 파일을 폴더로 끌어 옮깁니다. 트리와 카드처럼 다른 영역 사이로도 옮겨지는지, 자기 안이나 지금 폴더에는 놓이지 않는지, 끌기를 취소하면 강조가 사라지는지 확인합니다. |
| [tree-drag.mjs](../tree-drag.mjs) | `bindTreeDrag` | 계층의 줄을 끌어 순서와 부모를 바꿉니다. 넣을 수 없는 자리에 표시가 없는지, Esc로 취소되는지, 접힌 줄에 머물면 펼쳐지는지 확인합니다. |
| [state-icons.mjs](../state-icons.mjs) | `stateIconName`, `stateShapes` | 상태별 아이콘을 등록합니다. 색을 제거해도 상태를 구분할 수 있어야 합니다. |
| [element-heading.mjs](../element-heading.mjs) | `elementIcon`, `elementMenuHeading` | 선택 요소의 종류와 이름을 메뉴에 표시합니다. 긴 이름을 확인합니다. |
| [tooltip.mjs](../tooltip.mjs) | `initTooltips` | 툴팁을 초기화합니다. 포커스와 포인터로 확인하고 Esc로 닫습니다. |
| [scrollbar.mjs](../scrollbar.mjs) | `initOverlayScrollbar` | 오버레이 스크롤을 초기화합니다. 끝 행과 조작 영역이 가려지지 않아야 합니다. |
| [ui-themes.mjs](../ui-themes.mjs) | `UI_THEMES`, `createThemePicker`, `isUiTheme`, `themeChoices` | 통합 테마를 선택합니다. 창은 createThemePicker, 설정 창 안의 목록은 themeChoices입니다. 적용과 닫기 뒤 여러 패널의 색을 대조합니다. |
| [api-keys.mjs](../api-keys.mjs) | `createKeyManager`, `keyList` | 공용 키 설정을 엽니다. 창은 createKeyManager, 설정 창 안의 목록은 keyList입니다. 검수 자료와 로그에 실제 키를 남기지 않습니다. |
| [settings.mjs](../settings.mjs) | `openSettings` | 왼쪽 분류 목록이 있는 설정 창을 엽니다. 분류를 오가도 입력 중인 값이 남고, 닫으면 연 버튼으로 포커스가 돌아와야 합니다. |
