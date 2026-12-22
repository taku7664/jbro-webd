# 디자인 시스템 출력

프로젝트 토큰과 컴포넌트 마스터로 다른 프로젝트·개발자가 쓸 파일을 `<프로젝트>/WebD/system/`에 만듭니다. 편집기 **파일 → 디자인 시스템 출력**과 CLI `system build`가 같은 계산을 씁니다.

| 파일 | 내용 |
|---|---|
| `tokens.css` | CSS 변수(첫 모드는 `:root`, 다크는 `[data-theme="dark"]`와 시스템 다크) |
| `tailwind.css` | Tailwind v4 `@theme` |
| `tokens.json` | 모드를 한 파일로 묶은 DTCG |
| `DESIGN.md` | 쓰는 규칙, 토큰 표, 컴포넌트 |
| `styleguide.html` | 견본 페이지 |
| `components/<이름>.html` | 컴포넌트 CSS와 기본 인스턴스 HTML |

[CLI 출력 명령](../../reference/cli.md#시스템-출력)
