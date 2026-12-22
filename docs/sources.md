# 참고 자료와 차용 범위

WebD는 아래 자료의 **구조와 판단 기준**을 참고해 우리 말로 새로 썼습니다. 문장을 그대로 옮기지 않았습니다. 확인 시점과 커밋은 표에 적었습니다.

WebD 스튜디오(`skills/webd-library`)의 출처와 디자인 토큰 자료는 [스튜디오 출처](studio/sources.md)에 따로 적었습니다.

## 공용 UI와 작업 화면 설계

| 1차 자료 | 검토한 내용과 적용 범위 |
|---|---|
| [Lamine & Cheng, Understanding and Supporting the Design Systems Practice](https://arxiv.org/pdf/2205.10713) | 디자인 시스템 이슈 분석과 실무자 인터뷰에서 부품의 동작과 제품 사용처에서 공용 부품을 도출하는 과정을 검토했다. 공용화 후보를 실제·확정 사용처와 대조하는 기준에 반영했다. |
| [GOV.UK Design System, Contribution criteria](https://design-system.service.gov.uk/community/contribution-criteria/) | 기존 부품과의 중복, 구체적인 수요, 여러 맥락의 사용성을 확인하는 실무 기준을 재사용 판단과 사용처 검증에 반영했다. |
| [W3C WAI, Developing a Keyboard Interface](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/) | 키보드 포커스와 선택의 구분, 복합 위젯 안에서의 이동과 포커스 유지 원칙을 상태 검증에 반영했다. |
| [McDougall & Isherwood, What’s in a name?](https://doi.org/10.3758/BRM.41.2.325) | 아이콘 식별 학습에서 도상과 기능의 의미상 거리 및 친숙도가 미친 영향을 검토했다. 아이콘과 라벨을 고르는 기준에 반영했다. |
| [Tuch 외, The role of visual complexity and prototypicality regarding first impression of websites](https://research.google/pubs/the-role-of-visual-complexity-and-prototypicality-regarding-first-impression-of-websites-working-towards-understanding-aesthetic-judgments/) | 웹 첫인상의 미적 평가에서 시각적 복잡도와 익숙한 구조가 미친 영향을 검토했다. 전체 화면의 정보량과 위계를 검토하는 참고 근거로 쓴다. 편집 작업의 성공률이나 최적 배치를 측정한 연구는 아니다. |
| [Gleicher 외, Visual Comparison for Information Visualization](https://graphics.cs.wisc.edu/Papers/2011/GAWJHR11/paper.pdf) | 나란히 보기, 겹치기, 차이 자체를 표시하는 비교 방식의 분류를 화면 비교 과업에 응용했다. |

## 자료별로 가져온 것

WebD 스튜디오의 썸네일 호버는 켄 번즈 효과에서 시작 구도와 끝 구도를 달리하는 방식을 참고했다. 1초 대기, 확대율과 이동 거리는 목록에서 카드를 비교하는 상황에 맞춰 정했다. [Apple iMovie 사용 설명서](https://support.apple.com/en-ph/guide/imovie/movc6e02f503/mac)

| 자료 (커밋) | 라이선스 | 가져온 것 | WebD 위치 |
|---|---|---|---|
| [Impeccable](https://github.com/pbakaus/impeccable) (613fbf8) / [impeccable.style](https://impeccable.style/) | Apache-2.0 | 화면 모드 4개와 모드별 허용 범위, Operate에서 세계가 빌려주는 것은 서체·팔레트·밀도·시그니처 하나뿐이라는 규칙(mode-operate), 품질 하한선과 브라우저 표면, AI 기본값 군집과 따뜻한 주제에서 자주 나오는 모델 기본값(new-work 「Calibration」), 색 전략 4가지와 쓰는 장면으로 밝기 정하기, 작업 명령 체계(critique·audit·polish 등), 사용자 검토 전에 명백한 결함을 거르는 자동 비평, PRODUCT.md·DESIGN.md 분리 | `reference/modes.md`, `visual-quality.md`, `craft-floor.md`, `ai-tells.md`, `ops/`, `verify.md` |
| [design-for-ai](https://github.com/ryanthedev/design-for-ai) (37d7ae6) | README에 MIT, LICENSE 파일 없음 | 위계는 여백 → 굵기 → 크기 → 색 → 장식 순으로 한 요인씩(7장), 표 테두리의 1+1=3(7장), 지배 요소와 방향(6장), 단순한 비율 체계(5장), 레퍼런스 충돌·4축·시그니처·pin(design-dna), 아키타입·미학 계열, 딜러·OKLCH 팔레트·정적 검출기의 아이디어, 화면 종류별 밀도·터치 기준(surfaces) | `reference/visual-quality.md`, `direction.md`, `archetypes.md`, `scripts/dealer.mjs`, `palette.mjs`, `detect.mjs` |
| [ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) (4f2dbb6) | MIT | 접근성 우선순위, 배포 전 점검표, 검사 폭(375/768/1024/1440), 4/8 간격 리듬, 라이트·다크 대비 규칙(pro-rules) | `reference/craft-floor.md`, `verify.md`, `visual-quality.md` 6절 |
| [claude-design-styles](https://github.com/chrismccoy/claude-design-styles) (04db634) | LICENSE 파일 없음 | "스타일당 파일 하나 + 짧은 목록, 이름으로 찾기" 형식 | `styles/INDEX.md`, `styles/_template.md` |
| [Anthropic frontend-design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md) | 저장소 LICENSE 참조 | 주제 세계에서 출발, 계획 → 브리프 대조 → 구현, AI 기본값 군집과 템플릿 장식 목록, 과감함은 한 곳에, 장신구 하나 빼기 | `reference/context.md`, `build.md`, `ai-tells.md`, `visual-quality.md` 8절 |
| [Reddit r/ClaudeCode: How Do You Create UI Designs That Don't Look AI-Generated?](https://www.reddit.com/r/ClaudeCode/s/10ONaqkJes) | — | 이미지를 글로 옮기지 않기, 첫 결과는 스케치, 2차 패스, 좋은 화면에서 시스템 뽑기, 비평을 스펙으로 | `reference/direction.md` 경로 B·D, `build.md`, `verify.md` |

## 가져오지 않은 것

- **claude-design-styles 스타일 원문 53개**: 라이선스가 없어 형식만 참고했습니다. `styles/`의 20개는 직접 썼습니다.
- **ui-ux-pro-max 데이터**(스타일·폰트 짝·업종 추론 CSV): 업종 평균으로 수렴하는 성향 때문에 넣지 않았습니다. `industries.md`는 "지킬 것과 흔한 기본값"만 적은 별도 표입니다.
- **Impeccable의 도구 체계**(concept-seed, 결정 페이지, 이미지 생성 comp, build-phase 게이트, comp-diff): 개념(배정된 방향, 마감 리뷰)만 가져오고 도구는 옮기지 않았습니다.
- **코드**: 검출기·딜러·팔레트·렌더 검사는 아이디어만 참고해 새로 작성했습니다.

## 읽은 범위 (정직하게)

- 1차 작성(2026-11-09 오전)에는 각 저장소의 목차·분량과 일부 문서만 읽고 구조를 다시 썼습니다. 그 결과 과정·금지 규칙은 갖췄지만 "보기 좋게 만드는 기준"이 비어, 시험 화면이 검사는 통과하고 보기에는 구렸습니다.
- 2차 보강(같은 날 오후)에 미감 관련 원문을 다시 읽었습니다: Impeccable `mode-operate`, `operate`, `craft-floor`, `new-work`, `layout`, `typeset`; design-for-ai 5·6·7장과 `surfaces`, `techniques` 목차; frontend-design 전문; ui-ux-pro-max `pro-rules`; Impeccable `colorize`, `polish`, `quieter`. 그 내용이 `visual-quality.md`와 `modes.md` Operate 절에 들어갔습니다.
- 아직 전문을 읽지 않은 것: Impeccable `critique.md`(854줄) 등 명령 문서 다수, design-for-ai 1–4·8·9장 전문과 `checklists.md`, claude-design-styles 스펙 대부분.

### 플러그인 설치 형식 (2026-11-12)

- [OpenAI Developers, Package your plugin](https://developers.openai.com/plugins/build/plugins): Codex용 `plugin.json`의 스킬 자동 발견 방식, 저장소 `.agents/plugins/marketplace.json` 위치, 저장소 루트 기준 `source.path`, 로컬 마켓플레이스 설치 명령을 확인했다. 적용: `.agents/plugin.json`, `.agents/plugins/marketplace.json`, README 설치 안내. 코드나 문구를 복제하지 않았다.

### 편집기 작업 공간 검토 (2026-11-25)

- [Unity Editor 작업 공간](https://docs.unity3d.com/Manual/CustomizingYourWorkspace.html)에서 탭 이동, 도킹 위치 미리보기, 레이아웃 복원을 확인했다. WebD 도킹의 비교 기준으로 검토했다.
- [Dockview](https://dockview.dev/)의 JavaScript 지원, 탭 그룹과 패널 분할·분리 기능을 확인했다. 도킹 라이브러리 후보로만 검토했다.

### JBRO 모노그램의 선 방향 검토 (2026-11-25)

- [van der Lans 외, Cross-National Logo Evaluation Analysis (2009)](https://business.columbia.edu/sites/default/files-efs/pubfiles/4563/cross_national_logo.pdf)의 §2에서 로고의 평행선 수와 비례를 별도 조형 요소로 정의한 방식을 참고했다. JBRO 프리셋에서는 J 윗획의 수평 평행선과 리본의 반복 사선을 따로 측정했다. 30°는 기존 시안에 맞춰 선택한 작업 각도다.

### 편집기 전체 화면 배치 (2026-11-25)

- [Adobe Photoshop 작업 영역](https://helpx.adobe.com/photoshop/desktop/get-started/learn-the-basics/workspace-overview.html)의 데스크톱 화면에서 문서 창·도구 옵션·우측 패널의 위치를 비교했다.
- [Unity와 Unreal Editor 비교 화면](https://dev.epicgames.com/documentation/en-us/unreal-engine/unity-to-unreal-engine-overview)과 [Unreal Editor 인터페이스](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-editor-interface)에서 계층과 속성, 뷰포트 조작, 문서 전체 명령의 구분을 확인했다. WebD는 문서 정보는 헤더에, 미리보기 상태와 편집 이력은 캔버스 상단 한 줄에, 선택·보기는 무대 안에 배치했다. 편집 이력의 오른쪽 정렬은 WebD의 배치 결정이다.
