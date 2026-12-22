# 탭·메뉴·피드백

해당 상황의 ‘쓰는 것’ 열에서 공용 부품을 고릅니다.

| 상황 | 쓰는 것 | 쓰지 않는 것 |
|---|---|---|
| 같은 자리에서 내용 바꾸기 | `setupTabStrip` → `.ui-tab-strip` | 세그먼트 |
| 열린 파일(통합 화면 문서 탭) | `setupTabStrip` 탭 하나가 파일 하나: 파일 아이콘 + 이름 + 닫기. 줄 끝에 열린 탭 목록 `moreMenuButton()` | 탭 개수 제한, 넘친 탭 숨기기 |
| 한 파일을 여는 작업 공간이 여럿 | 문서 패널 머리글(`.ui-panel-head`) 오른쪽 `segments()` | 도구마다 같은 파일의 탭을 따로 열기 |
| 작업 단계 | 단계가 탭이면 `.ui-tab-strip` 탭 앞에 `.ui-step-num`, 단계 이동이면 `nav.ui-steps` > `button.ui-step[aria-current=step]` + `.ui-step-num`. 끝의 다음 단계 버튼은 같은 줄 오른쪽(28) | 테두리 상자형 단계, 단계 사이 선, 번호를 `.ui-badge`로 |
| 오른쪽 클릭·더보기 메뉴 | 항목 배열을 `openMenu(항목, { x, y } 또는 { anchor })`로 띄움. 요소에 붙일 때는 `bindContextMenu(영역, 선택자, 항목 함수)`, 더보기 버튼은 `moreMenuButton()` | 도구 전용 메뉴, `menuPanel`·`menuItem`으로 항목을 하나씩 조립하기 |
| 탭·도킹 탭 오른쪽 클릭 | `setupTabStrip(…, { menu })`, 도킹은 `createDockWorkspace`의 `tabMenu`. 항목은 `composeMenu(메뉴 이름, 기본 항목, 맥락)`으로 만들고, 다른 코드가 덧붙일 때는 `extendMenu(메뉴 이름, 함수)` | 탭마다 contextmenu 이벤트 직접 달기, 기본 항목 복사 |
| 설명 | `data-tip`(툴팁) | 화면에 안내 문장 |
| 묻고 확인받기 | `confirmDialog({ title, message, confirm, danger })` | 브라우저 `confirm()`, 도구 전용 모달 |
| 알리기만 하는 창 | `alertDialog()` | `alert()` |
| 여러 칸 입력·편집 창 | `openDialog()`, 오래 떠 있는 편집 창은 `<dialog class="ui-dialog">` + `.ui-dialog-head/-body/-foot` | 도구 전용 대화상자 모양·배경막 |
| 끝났다고 잠깐 알리기 | `toast(문장, { action })` (`feedback.mjs`) | 도구 전용 알림 상자, `#status` 글자 |
| 글 복사 | `copyText(글, 완료 문구)`, 알림 없이 쓰기만은 `writeClipboard(글)` (`feedback.mjs`) | `navigator.clipboard.writeText` 직접 부르기 + 도구마다 try/catch |
| 1초 넘는 로딩(영역 전체) | `showLoading(영역)` | 도구 전용 스피너 |
| 오래 걸리고 진행률을 아는 일(생성·내보내기) | `progressBar({ done, total })` (`loading.mjs`) | 도구마다 막대를 그리거나 숫자만 보여 주기 |
| 미리보기 자리(그림·iframe) | `showSkeleton(영역, 대상)` | 회색 상자 직접 그리기 |
| 내용이 없음 | `emptyState(아이콘, 문장, { actions })` → `.ui-empty` | 도구마다 다른 빈 화면, `.ui-empty`를 직접 조립하기 |
| 날짜·시각 표시 | `formatTime(값, { style })`, 툴팁에 전체 시각이 필요하면 `timeElement()` (`format.mjs`) | `toLocaleString` 직접 부르기, 도구마다 만든 날짜 함수 |
| 개수 표시(천 단위 쉼표) | `formatCount(값)` (`format.mjs`) | `toLocaleString()` 직접 부르기 |
| 파일 받기(선택 창·끌어 놓기·붙여넣기) | `filePicker(받기, { accept })`, 영역에는 `acceptFiles(영역, 받기)`, 빈 자리에는 `dropZone(받기)` (`file-drop.mjs`) | 숨은 `input[type=file]`·drop·paste 처리를 도구마다 다시 쓰기 |
| 만든 파일 내려받기 | `saveBlob(Blob, 파일 이름)` (`file-drop.mjs`) | `URL.createObjectURL`·숨은 `a` 클릭·주소 해제를 도구마다 다시 쓰기, 클릭 직후 주소 해제 |
