# 공용 CSS 역할표

클래스 변경 시 실제 CSS와 대조합니다.

공용 CSS의 `.ui-` 클래스는 아래 역할로 관리합니다. 내부 요소의 이름도 검수용으로 포함합니다. 조립할 때는 [선택표](../DESIGN.md)의 컴포넌트를 사용하고 내부 요소를 직접 복제하지 않습니다.

| 역할 | 클래스 | 검수 기준 |
|---|---|---|
| 문서 머리글 | `.ui-top`, `.ui-doc`, `.ui-doc-name`, `.ui-doc-back`, `.ui-doc-tools`, `.ui-doc-sep`, `.ui-chrome-control`, `.ui-save-state` | 이름이 길어도 돌아가기와 저장을 가리지 않습니다. 저장 안 됨은 색과 점 둘 다로 보입니다. |
| 패널과 목록 | `.ui-surface`, `.ui-workspace`, `.ui-pane-card`, `.ui-panel-head`, `.ui-panel-title`, `.ui-title`, `.ui-meta`, `.ui-badge`, `.ui-card`, `.ui-card-compact`, `.ui-card-icon`, `.ui-card-preview`, `.ui-tile`, `.ui-tile-picture`, `.ui-tile-name`, `.ui-empty` | 제목·개수·빈 상태를 구분하고 목록과 도구 모음에 같은 강조를 반복하지 않습니다. |
| 버튼 변형 | `.ui-control`, `.ui-primary`, `.ui-danger`, `.ui-quiet`, `.ui-chip`, `.ui-link` | 강조와 위험을 구분합니다. 조용한 버튼도 포커스 표시를 유지합니다. 메뉴처럼 쓰는 선택 상자는 `.ui-select.ui-quiet`로 테두리와 바탕을 지웁니다. |
| 아이콘 동작 | `.ui-icon-button`, `.ui-icon-round`, `.ui-icon-row`, `.ui-icon-compact`, `.ui-icon-quiet`, `.ui-icon-plain`, `.ui-icon-toggle` | 조용한 버튼에 plain을 함께 쓰면 마우스를 올려도 배경이 투명합니다. 도구에서 기호를 그리지 않고 이름과 상태를 제공합니다. 가로와 세로는 같고(32·28·24) round는 원형입니다. 안쪽 아이콘은 버튼 규격을 따릅니다. |
| 속성 편집 | `.ui-property`, `.ui-label`, `.ui-numeric`, `.ui-range`, `.ui-select`, `.ui-input`, `.ui-input-quiet` | 입력 종류가 바뀌어도 이름과 값의 시작선을 유지합니다. |
| 검색 | `.ui-input-group`, `.ui-search-field`, `.ui-search-input`, `.ui-search-clear` | 돋보기 앞과 뒤에 각각 `--space-4`(8px)를 둡니다. 앞은 그룹, 뒤는 입력의 기본 여백을 씁니다. 지우기 버튼이 나타나도 글자 시작점은 유지하고 지우면 포커스와 결과 목록을 복구합니다. |
| 선택 | `.ui-switch`, `.ui-switch-button`, `.ui-choice`, `.ui-segments`, `.ui-segment-icon`, `.ui-stepper`, `.ui-zoom` | 아이콘만 있는 세그먼트 칸과 스테퍼 버튼은 24 정사각형입니다. 한 값 선택, 즉시 적용, 단계 조절을 구분합니다. 배율 맞춤 버튼은 맞춤 상태에서만 눌린 모양입니다. 한 번 맞추고 끝나는 도구는 `fit.toggle: false`로 눌림 상태 없이 둡니다. |
| 파일 받기와 썸네일 | `.ui-drop`, `.ui-drop-target`, `.ui-thumb` | 끄는 동안 테두리만 바뀌고 크기는 그대로입니다. 썸네일 크기는 도구 CSS가 정하고 그림은 잘리지 않게 담깁니다. |
| 색 고르기 | `.ui-color-picker`, `.ui-color-field`, `.ui-color-thumb`, `.ui-color-hue`, `.ui-color-alpha`, `.ui-color-line`, `.ui-color-chip`, `.ui-color-hex`, `.ui-color-recent`, `.ui-color-swatch` | 고정 스펙트럼(`--spectrum-*`)만 테마와 상관없이 쓰고 나머지 테두리·모서리는 테마를 따릅니다. 칸 폭이 좁아도 손잡이가 칸 밖으로 잘리지 않습니다. |
| 접는 선택 | `.ui-disclosure`, `.ui-checkbox`, `.ui-check-mark`, `.ui-check-groups`, `.ui-check-all`, `.ui-check-items` | 부분 선택을 색상과 표시로 구별합니다. 표시용 마크를 실제 체크박스 대신 쓰지 않습니다. |
| 계층과 목록 | `.ui-tree`, `.ui-tree-flat`, `.ui-tree-item`, `.ui-tree-row`, `.ui-tree-toggle` | 선택 표시·연결선·펼침 표시는 트리 모듈이 소유합니다. |
| 탭과 끌기 | `.ui-tab-strip`, `.ui-tab-group`, `.ui-tab-close`, `.ui-steps`, `.ui-step`, `.ui-step-num`, `.ui-drag-surface`, `.ui-drag-handle` | 닫기와 탭 이동을 구분하고 이동 후 포커스를 확인합니다. 단계 줄과 단계 탭은 탭 줄과 같은 모양이고, 패널 머리글 높이는 탭 줄과 같은 28입니다. |
| 이미지와 시간 | `.ui-canvas-tools`, `.ui-play`, `.ui-checkerboard`, `.ui-checkerboard-fine`, `.ui-marquee`, `.ui-point`, `.ui-resize-handle`, `.ui-snap-line`, `.ui-animation`, `.ui-filmstrip` | 투명 배경, 영역 표시, 기준점, 크기 손잡이, 정렬선과 재생 헤드를 결과물에 섞지 않습니다. |
| 요소와 편집 입력 | `.ui-element-chip`, `.ui-chip-name`, `.ui-composer`, `.ui-compose-input`, `.ui-compose-send`, `.ui-extra-actions`, `.ui-extra-list` | 긴 이름과 여러 줄 입력에서 전송 동작을 가리지 않습니다. |
| 대화상자 | `.ui-dialog`, `.ui-dialog-head`, `.ui-dialog-body`, `.ui-dialog-foot`, `.ui-dialog-error`, `.ui-dialog-sm`, `.ui-dialog-lg`, `.ui-dialog-xl` | 긴 본문을 스크롤해도 확정·닫기와 오류를 찾을 수 있어야 합니다. |
| 대기와 알림 | `.ui-loading`, `.ui-spinner`, `.ui-skeleton`, `.ui-skeleton-host`, `.ui-progress`, `.ui-progress-fill`, `.ui-toast` | 응답이 끝나거나 작업을 닫으면 표시를 정리합니다. 진행 막대는 길이만 바꾸고 색·높이는 공용 값을 씁니다. |
| 도움과 접근성 | `.ui-help`, `.ui-shortcut`, `.ui-tip`, `.ui-sr-only` | 화면 읽기 이름과 툴팁을 나누고 키보드로도 접근합니다. |
| 스크롤 | `.ui-scroll-thumb`, `.ui-overlay-scroll` | 스크롤 끝에서 마지막 행과 포커스를 가리지 않습니다. |
| 공용 설정 | `.ui-theme-picker`, `.ui-theme-choices`, `.ui-key-manager`, `.ui-key-list`, `.ui-settings`, `.ui-settings-nav`, `.ui-settings-page` | 각 도구는 공용 설정 화면을 호출합니다. 설정 창은 분류를 바꿔도 창 크기가 그대로입니다. |
