# 참고 자료와 차용 범위

## jbro-studio WebD Studio로 덮어쓰기 — 2026-12-22

jbro-studio 저장소 `plugins/webd-studio`(main 2e7376a)로 `skills/webd-library`를 덮어쓰고, 공용 UI kit와 도구(`plugins/studio`)를 `vendor/studio`에 복사했습니다. 프로젝트 구조만 라이브러리와 가상 폴더로 바꿨습니다. 스프라이트·9-slice 내보내기는 함께 빠졌습니다.

## H2A Studio에서 복제 — 2026-12-21

WebD Studio는 jbro-studio 저장소 `plugins/h2a-studio`(main 9fd64f0)를 복제해 이름을 바꾸고 스프라이트·컴포넌트·Godot·씬 내보내기를 걷어 낸 것입니다. H2A가 WebD 라이브러리에서 갈라져 나올 때의 출처 기록은 jbro-studio 저장소 `plugins/h2a-studio/docs/sources.md`에 있습니다.

## 디자인 토큰 — 2026-12-21

토큰 원본 형식과 편집 방식을 정할 때 읽은 자료입니다. 코드는 가져오지 않았습니다.

- R1 [DTCG Format 2025.10](https://www.designtokens.org/tr/2025.10/format/): §5.1 `$value` 필수, §7 `{a.b}` 별칭과 순환 금지, §6.4 `$extends`, §4.2 `.tokens.json` 확장자.
- R2 [DTCG Resolver 2025.10](https://www.designtokens.org/tr/2025.10/resolver/): §4.1 sets·modifiers·resolutionOrder로 라이트·다크 같은 모드를 나눕니다. §2.1은 같은 속성을 여러 modifier가 건드리는 구성을 권하지 않습니다.
- R3 Figma [변수 모드](https://help.figma.com/hc/en-us/articles/15343816063383-Modes-for-variables) · [변수 관리와 스코프](https://help.figma.com/hc/en-us/articles/15145852043927-Create-and-manage-variables): 모드를 열로 두는 표, 속성별로 고를 수 있는 변수를 좁히는 스코프.
- R4 [Penpot 디자인 토큰](https://help.penpot.app/user-guide/design-tokens/): 세트 순서대로 덮어쓰고, 이름을 바꾸면 참조를 다시 연결합니다.
- R5 [Style Dictionary DTCG 지원](https://styledictionary.com/info/dtcg/): 2025.10은 아직 완전히 지원하지 않아 외부 패키지 없이 직접 해석합니다.
- R6 [stylelint-declaration-strict-value](https://github.com/AndyOGo/stylelint-declaration-strict-value): 정한 속성에 `var()`만 허용하는 규칙과 `ignoreValues`. 자동 수정은 기본으로 들어 있지 않습니다.

확인하지 못한 것: Figma가 직접 쓴 값을 화면에서 어떻게 구분하는지, 직접 쓴 값을 변수로 일괄 치환하는 기능이 있는지.
