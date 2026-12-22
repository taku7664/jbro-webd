# JBro Studio 디자인 시스템

모든 Studio 화면에 적용합니다. [편집기 작업 순서](docs/workflow.md)에서 비교 대상을 정한 뒤 바꾸는 조작에 맞는 표만 확인합니다.

## 조작 선택표

| 만들려는 UI | 먼저 볼 표 | 동작을 바꿀 때 |
|---|---|---|
| 파일, 속성 행, 버튼, 입력, 색 선택 | [파일과 입력](docs/choose-controls.md) | [인스펙터](docs/inspector.md) · [버튼과 입력](docs/controls.md) |
| 탭, 메뉴, 알림, 대화상자 | [탭과 피드백](docs/choose-feedback.md) | [탭과 메뉴](docs/feedback.md) |
| 트리, 도킹, 레이어, 단축키 | [패널과 단축키](docs/choose-layout.md) | [도킹과 선택](docs/dock.md) |

## 필요한 경우에만 확인

- 공용 부품을 고칠 때 [공용화](docs/sharing.md), [편집 API](docs/api-actions.md), [셸 API](docs/api-shell.md), [CSS 역할표](docs/css.md)를 해당 범위만 확인합니다.
- 값을 정할 때 [색과 대비](docs/colors.md), [간격과 글자](docs/typography.md), [모서리와 크기](docs/dimensions.md), [층과 움직임](docs/motion.md)에서 토큰을 고릅니다.
- [근거](docs/evidence.md)는 규칙을 재검토할 때 읽습니다.

작업 후 [접근성과 문구](docs/accessibility.md)를 점검하고 [자동 검사](docs/checks.md)와 실제 화면 확인을 마칩니다.
