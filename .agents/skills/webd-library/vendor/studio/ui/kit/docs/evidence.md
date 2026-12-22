# 화면 규칙의 근거

규칙을 재검토할 때만 외부 근거와 채택한 범위를 확인합니다.

직접 읽은 공개 문서에서 가져왔습니다(2026-12-06 확인). 문서에 없는 값만 자체로 정했고 그렇게 표시했습니다.

| 영역 | 따른 시스템 | 출처 |
|---|---|---|
| 토큰 구조, 색 역할, 대비 기준, 모서리 단계, 비활성 표현, 모달·토스트 동작 | KRDS(대한민국 정부 디자인 시스템) | [색상](https://www.krds.go.kr/html/site/style/style_02.html) · [형태](https://www.krds.go.kr/html/site/style/style_04.html) · [모달](https://www.krds.go.kr/html/site/component/component_04_05.html) · [토스트](https://www.krds.go.kr/html/site/component/component_12_05.html) |
| 데스크톱 편집기 밀도(글자 13px 기준), 툴팁, 버튼·다이얼로그, 탭, 빈 상태, 로딩 | JetBrains IntelliJ UI Guidelines | [Typography](https://plugins.jetbrains.com/docs/intellij/typography.html) · [Tooltip](https://plugins.jetbrains.com/docs/intellij/tooltip.html) · [Button](https://plugins.jetbrains.com/docs/intellij/button.html) · [Tabs](https://plugins.jetbrains.com/docs/intellij/tabs.html) · [Empty state](https://plugins.jetbrains.com/docs/intellij/empty-state.html) · [Progress](https://plugins.jetbrains.com/docs/intellij/progress-indicators.html) |
| 움직임 시간과 가속 곡선 | IBM Carbon (productive) | [Motion](https://carbondesignsystem.com/elements/motion/overview/) |
| 화면 문구 | Toss UX 라이팅 | [앱인토스 UX 가이드](https://developers-apps-in-toss.toss.im/design/consumer-ux-guide.md) |
| 그림자 수치, 메뉴 규칙, 층(z-index) | 자체 결정 | 위 문서에 수치가 없음 |

## 1.1 편집기 사용 흐름과 검증에 추가한 근거 (2026-12-08)

| 근거 | Studio에서 채택한 판단 |
|---|---|
| [VS Code Views](https://code.visualstudio.com/api/ux-guidelines/views) | 기존 패널을 우선 사용하고 패널 전용 명령을 가까이 둡니다. |
| [Carbon Slider 접근성](https://www.carbondesignsystem.com/building-blocks/core/components/slider/accessibility) | 슬라이더와 정밀 입력을 키보드로 차례로 조작합니다. |
| [WAI-ARIA APG Tree View](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/) · [Checkbox](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/) | 포커스와 선택을 구분하고 방향키 및 부분 선택 상태를 검증합니다. |
| [GOV.UK 기여 기준](https://design-system.service.gov.uk/community/contribution-criteria/) | 다른 화면에서의 재사용, 기존 패턴과의 일관성, 실제 사용 흐름을 검토합니다. |

위 자료는 설계 근거입니다. 아래 작업 배치와 치수, 검수 시나리오는 Studio 자체 결정입니다. 자동 검사 통과가 접근성 표준 전체 준수나 사용자 조사 완료를 뜻하지 않습니다.
