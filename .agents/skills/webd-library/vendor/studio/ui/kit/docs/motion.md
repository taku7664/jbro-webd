# 그림자와 움직임

겹침 순서와 애니메이션을 정합니다.

## 3.6 그림자와 층 (자체 결정)

| 토큰 | 쓰는 곳 |
|---|---|
| `--shadow-raised` | 끌고 있는 것, 살짝 떠 있는 표시, 바닥 위 패널 카드 |
| `--shadow-range-fill` | 슬라이더 손잡이의 왼쪽 채움 전용 |
| `--shadow-floating` | 메뉴·팝오버·선택 목록·툴팁·토스트 |
| `--shadow-overlay` | 대화상자·떠 있는 도킹 창 |
| `--backdrop` | 대화상자 뒤 배경막 |

| 층 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| `--z-sticky` | 50 | 붙박이 막대(appbar), 겹친 스크롤 손잡이 |
| `--z-popover` | 100 | 메뉴·팝오버 |
| `--z-toast` | 200 | 토스트 |
| `--z-tooltip` | 300 | 툴팁, 도킹 안내 표시 |
| `--z-drag` | 400 | 끌고 있는 미리보기 |

- 컴포넌트 안에서만 겹치는 순서는 `isolation: isolate`를 건 상자 안에서 `-1`~`3` 정수로 씁니다.
- 대화상자는 `<dialog>`의 `showModal()`(브라우저 최상위 층)을 쓰므로 z-index가 필요 없습니다.
- 테두리처럼 쓰던 `box-shadow: 0 0 0 1px …`는 `outline`이나 `border`로 씁니다. 안쪽 표시선(`inset`)은 색이 토큰이면 됩니다.

## 3.7 움직임 (Carbon productive)

| 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| `--duration-fast` | 70ms | 누름·호버 색 바뀜, 툴팁 사라짐 |
| `--duration-fade` | 110ms | 나타나고 사라지기(툴팁·팝오버·탭 색) |
| `--duration-move` | 150ms | 짧은 이동·작은 펼침(스위치 손잡이, 도킹 미리보기) |
| `--duration-expand` | 240ms | 펼침, 토스트 등장 |
| `--duration-slow` | 400ms | 큰 펼침(드묾) |
| `--duration-spin` / `--duration-shimmer` | 800ms / 1200ms | 스피너 한 바퀴 / 스켈레톤 한 번 쓸기 |
| `--delay-loading` | 1000ms | 로딩 표시가 보이기까지 기다림(1초 안에 끝나면 안 보임) |

- 가속 곡선: 제자리 변화 `--ease-standard`, 나타남 `--ease-enter`, 사라짐 `--ease-exit`, 회전 `linear`.
- 모든 움직임은 `@media (prefers-reduced-motion: no-preference)` 안에 둡니다. 움직임을 꺼도 상태는 보여야 합니다(예: 스피너는 멈춘 고리로 남음).
- 툴팁 지연 500ms는 JS(`tooltip.mjs`)에 있습니다.
