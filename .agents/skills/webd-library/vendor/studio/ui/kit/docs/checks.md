# 디자인 규칙 검사

코드 작성 후 직접 검사를 실행하거나 위반 이름을 찾습니다.

`plugins/studio/scripts/design-lint.mjs`가 CSS와 화면 코드를 검사합니다. 화면 코드는 Git에 있는 `ui/`·`ui/` 폴더의 `.mjs`·`.html`과 그 밖의 `.html`입니다(`tests/`·`vendor/`·`docs/` 제외). 공용 포즈 화면도 기본 검사합니다. 다른 경로의 화면은 lintRoot의 uiPaths에 추가합니다.

| 규칙 | 잡는 것 |
|---|---|
| `unknown-scale` · `scale-override` | 정의되지 않은 단계 토큰 참조, 도구에서 단계 토큰 재정의 |
| `kit-override` | 공용 .ui- 선택자의 색·테두리·글꼴·간격 등 모양 속성을 !important로 덮기 |
| `inline-appearance` | JS에서 style.color, background, fontSize, padding 등 검사 대상에 직접 대입한 금지 값 |
| `color-literal` | `#hex`·`rgb()`·`hsl()`·`white`·`black`(토큰 정의 파일과 고대비 모드 블록 제외) |
| `font-size` · `font-weight` · `line-height` · `letter-spacing` | 토큰이 아닌 글자 값 |
| `radius` · `shadow` · `z-index` | 토큰이 아닌 모양·층 값 |
| `duration` · `easing` | 토큰이 아닌 움직임 값 |
| `spacing` | 토큰이 아닌 padding·margin·gap |
| `outline-none` · `specificity-hack` · `reimplemented-control` | 도구 CSS에서 포커스 끄기, `:root body`, 컨트롤 다시 그리기 |
| `disabled-opacity` | `:disabled`·`[aria-disabled]` 규칙의 `opacity`(비활성은 `--disabled` 색) |
| `motion-unguarded` | `@media (prefers-reduced-motion: no-preference)` 밖에서 시간이 있는 `transition`·`animation`(0s 전환은 허용) |
| `formal-copy` | 화면 코드의 문자열·HTML 글자에 든 하십시오체(…니다·…십시오·되었) |
| `cancel-label` | 글자가 "취소" 하나뿐인 버튼·문자열 |
| `browser-dialog` | 파일 안에 같은 이름의 함수가 없는 `confirm()`·`alert()`·`prompt()` 호출 |
| `glyph-icon` | 문자열 속 ✕·✓·⚠ 같은 글자 기호와 이모지(kit 아이콘을 씁니다) |
| `control-size` | 도구 CSS가 `.ui-icon-button`의 폭·높이, `.ui-input`·`.ui-select`·`.ui-input-group`이나 태그·`:is()`·`:where()`로 고른 한 줄 입력·선택 칸의 높이를 다시 적기, 여러 줄 입력·목록형 선택 상자는 제외(공용 크기 클래스와 `--control-size`를 씁니다) |
| `icon-size` | `.ic` 아이콘의 폭·높이(`inline-size`·`block-size` 포함)나 `--ui-icon-size`에 토큰이 아닌 길이, `iconSvg(이름, 12·16·20 밖의 크기)` |

- 공용 UI(`plugins/studio/ui`)는 위반 0개여야 합니다(`plugins/studio/tests/design-system.test.mjs`).
- 각 도구도 위반 0개여야 합니다. 도구마다 `tests/design-system.test.mjs`가 Git에 있는 CSS와 화면 코드 전체를 검사합니다(H2A).
- 모든 플러그인의 허용 위반 수는 0입니다. --baseline이나 --update로 위반을 숨기지 않습니다.
- 색 대비는 `scripts/color-contrast.mjs`가 11개 테마 모두 잽니다.

변경한 대상에 해당하는 명령을 고릅니다. 아래 디자인 테스트는 공용 셸의 예입니다.

```
node plugins/studio/scripts/design-lint.mjs plugins/studio/ui --kit
node plugins/studio/scripts/design-lint.mjs plugins/h2a-studio/ui/editor.css   # 파일 몇 개만
node plugins/studio/scripts/design-lint.mjs --root plugins/studio --json
node --test plugins/studio/tests/design-system.test.mjs
node plugins/studio/scripts/color-contrast.mjs --all
```

직접 파일이나 UI 폴더를 지정하면 Git에 올리기 전의 CSS·MJS·HTML도 검사합니다. --root는 플러그인 폴더 하나를 지정하며 JSON의 checked로 검사한 파일 수를 확인합니다. [선택표](../DESIGN.md)의 클래스·함수와 [모듈 목록](../DESIGN.md)의 공개 이름, [CSS](css.md)의 CSS 역할도 공용 테스트에서 확인합니다.

계산된 스타일, 실제 포커스 순서, 잘림, 문구의 의미, 적합한 컴포넌트 선택은 실행 화면에서 확인합니다. 일반식으로 잡지 못하는 동적 코드와 여러 줄 문자열도 검토합니다.
