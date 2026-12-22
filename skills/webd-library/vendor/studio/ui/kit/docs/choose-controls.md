# 파일·도구·입력

해당 상황의 ‘쓰는 것’ 열에서 공용 부품을 고릅니다.

| 상황 | 쓰는 것 | 쓰지 않는 것 |
|---|---|---|
| 프로젝트 폴더의 파일 | `createProjectTree({ label, list, open })` — 실제 폴더 그대로, 폴더는 펼칠 때 읽고 검색은 프로젝트 전체 평면 목록 | 가상 폴더, 도구마다 만든 파일 목록 |
| 파일 종류 표시(트리·탭·패널 머리글) | `icon(fileIconName(파일 이름))` | 도구마다 확장자별 아이콘 표 만들기 |
| 인스펙터 속성 하나 | `propertyRow()` · `.ui-property` + `selectInput()` 또는 `rangeInput()`과 `numericInput()` | 도구별 행 너비와 XYZ 입력 묶음 |
| 접는 분류와 하위 일괄 선택 | `checkGroups()` · `.ui-check-groups` | 접을 때 선택 해제, 전체 체크 상태 별도 저장 |
| 계층과 목록 전환 | `arrangeTree()` | 표시 순서로 선택 ID 재계산 |
| 재생 막대·시간 눈금·곡선 | `playButton()`, `animationGrid()`, `animationRuler()`, `animationTrack()`, `playhead()` | 재생 상태별 버튼 교체, 별도 시간 눈금 |
| 화면 맨 위 메뉴 | `createMenubar` (`.appbar`) | 도구마다 만든 상단 막대 |
| 열린 프로젝트·문서 이름 | 메뉴 바 바로 오른쪽 `.ui-doc`: 아이콘 + `.ui-doc-name`(다른 대상으로 바꿀 수 있으면 `select.ui-doc-name`). 목록 화면이 따로 있으면 아이콘 앞에 돌아가는 링크 `a.ui-doc-back`(보이면 아이콘 자리를 대신함). 저장 상태·저장 버튼은 같은 줄 오른쪽 끝 `.ui-doc-tools` | 도구 이름·로고(통합 화면 탭에 있음), 도구마다 다른 자리의 제목 줄 |
| 문서 도구(위쪽 줄 오른쪽) | `.ui-doc-tools` 안을 이 순서로: 저장 상태 `saveStatus` → `.ui-save-state` · 버전 ┃ 되돌리기 · 다시 하기 ┃ 도구 고유 동작 ┃ 저장(`.ui-primary.ui-icon-button`). 없는 칸은 빼고 순서는 지키며, 묶음 사이는 `.ui-doc-sep`. 컨트롤은 28, 글자는 `--text-sm` | 도구마다 다른 순서, 캔버스 도구 줄에 둔 되돌리기, 조용한 저장 버튼 |
| 동작 하나(글자) | `button.ui-control` | `<a>`로 만든 버튼, 스타일 없는 `<button>` |
| 화면의 가장 중요한 동작 | `button.ui-primary` — 화면·대화상자마다 **하나** | 주요 버튼 여러 개 |
| 지우기 같은 위험 동작 | `button.ui-control.ui-danger`(대화상자 확정은 `.ui-primary.ui-danger`) | 빨간 색을 직접 칠하기 |
| 아이콘만 있는 동작 | `studioIconButton(icon, 이름)` → `.ui-icon-button` + `aria-label` + `data-tip`. 크기는 `.ui-icon-row`(28)·`.ui-icon-compact`(24), 원형은 `.ui-icon-round` 추가 | 아이콘 `<span>`에 onclick, 도구 CSS에서 폭·높이·아이콘 크기 지정 |
| 툴바 안 조용한 아이콘 | `.ui-icon-button.ui-icon-quiet` | 투명 버튼을 새로 정의 |
| 아이콘 모양이 상태를 보여 주는 토글(보이기·숨기기) | `.ui-icon-button.ui-icon-quiet.ui-icon-toggle` + `aria-pressed` + 상태별 아이콘 | 켜진 줄마다 강조색 채움 |
| 한 줄 글 입력 | `input.ui-input` | `.ui-field`(없앰), 도구 전용 입력 모양 |
| 컨트롤 위에 붙는 이름 | `label.ui-label`(글자 + 컨트롤) | 도구마다 라벨 크기·굵기·색 정하기 |
| 검색 | 돋보기가 있으면 `searchField(이름, 안내 문구)`(HTML에 있는 입력란은 `{ input }`으로 넘김), 없으면 `.ui-input-group` + `input.ui-input` + `addSearchClear` | 도구 전용 검색창, 돋보기 여백 개별 보정 |
| 값 고르기(목록) | `select.ui-select` | 직접 만든 드롭다운 |
| 2~5개 중 하나(보기 전환·도구 고르기·모드) | `segments()` 또는 `div.ui-segments` 안의 `button[aria-pressed]` | 탭처럼 꾸민 버튼 묶음, 도구 전용 세그먼트, 밑줄 탭 흉내 |
| 여럿 가운데 하나(칩 모양, 줄바꿈되는 많은 선택지) | `radioChoiceGroup()` 안의 `button.ui-choice` | 테두리 칩을 새로 그리기 |
| 켜고 끄기(바로 적용) | `.ui-switch`가 든 `button[aria-checked]` | 체크박스 |
| 제출 전에 고르는 값 | `input.ui-checkbox` | 스위치 |
| 숫자 한 칸 늘리고 줄이기 | `stepper()` → `.ui-stepper` | `input[type=number]` 날것 |
| 확대·축소(캔버스·이미지 배율) | `zoomControl({ label, change, fit })` → `.ui-stepper`(+ 맞춤 버튼 `.ui-zoom`). 배율 계산은 `stepZoom`·`fitZoom`·`zoomAround`·`wheelZoom` (`zoom.mjs`). 그림 칸 전체(맞춤 유지·Ctrl+휠 확대)는 `zoomView({ viewport, size, apply })` | 배율 `select`, % 슬라이더, 도구마다 만든 단계표·휠 계산, 맞춤 상태와 `ResizeObserver`를 도구마다 다시 쓰기 |
| 연속 값(투명도·크기) | `input[type=range].ui-range` | 브라우저 기본 모양 |
| 색 고르기(붓 색·칠할 색) | `colorPicker({ value, change })` → `.ui-color-picker`(채도·명도 칸, 색상 `.ui-range`, 16진 입력, 최근 색). 불투명도도 고르면 `alpha`를 준다. 밖에서 바꿀 때 `set`, 쓴 색을 남길 때 `remember` (`color-picker.mjs`) | `input[type=color]`, 도구마다 만든 색판·색상 막대 |
