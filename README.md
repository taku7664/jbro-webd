# WebD

WebD는 Codex와 Claude Code에서 웹·게임 UI를 만들고, 브라우저에서 직접 다듬는 로컬 디자인 도구입니다. 버튼이나 패널을 HTML·CSS로 만든 뒤 **WebD 스튜디오**에서 요소를 골라 간격과 색을 바꾸고, 수정 요청을 그 자리에 남길 수 있습니다.

![WebD 스튜디오 편집기. 가운데 비교 슬라이더의 이미지 영역을 선택하면 왼쪽 계층에 해당 요소가 표시되고 오른쪽 스타일 탭에 배치·간격·글자 값이 나타납니다.](docs/images/studio-editor.png)

*원본·후보 비교 슬라이더의 이미지 영역을 선택한 화면. 오른쪽 스타일 탭에서 간격과 글자 값을 바로 고칠 수 있습니다.*

## 시작하기

Windows에서는 저장소의 [webd-studio.cmd](webd-studio.cmd)를 더블클릭하면 스튜디오가 열립니다. 터미널에서는 Node.js 22 이상으로 저장소 루트에서 실행하세요.

```sh
node skills/webd-library/scripts/library.mjs open
```

Codex나 Claude Code에서 UI 제작을 요청하려면 [플러그인 설치](#설치)를 진행하세요. 설치 후에는 다음처럼 컴포넌트 하나로 시작할 수 있습니다.

> 원본 이미지와 수정본을 손잡이로 비교하는 슬라이더를 만들어 줘. WebD 스튜디오에 저장해서 직접 조작해 볼게.

## 스튜디오에서 할 수 있는 일

| 하고 싶은 일 | 사용 방법 |
|---|---|
| 저장한 UI 다시 찾기 | 홈의 가상 폴더와 검색으로 찾고 카드를 열어 편집합니다. |
| 특정 요소 수정 요청하기 | 요소 옆 코멘트 창에 남기면 채널로 연결한 Claude가 바로 답합니다. [코멘트 작업](skills/webd-library/features/comments/workflows/review-comments.md) |
| 디자인 시스템 세우기 | 라이브러리 전체가 쓰는 디자인 토큰과 컴포넌트 마스터를 만들고, 토큰 CSS·Tailwind 테마·DTCG·DESIGN.md·스타일가이드로 출력합니다. |
| 다른 프로젝트에서 재사용하기 | 문서의 HTML을 꺼내 가거나 디자인 시스템 출력 파일을 그대로 씁니다. |

![WebD 스튜디오 홈. 왼쪽에는 가상 폴더 트리가 있고 JBRO 폴더와 원본·후보 비교 슬라이더가 카드로 보입니다.](docs/images/studio-home.png)

*홈에 보이는 카드는 작업 예시입니다. JBRO 모노그램은 JBRO 가상 폴더 안에 있습니다.*

## 디자인 작업 흐름

`webd`는 화면의 목적과 스타일을 정하고 컴포넌트를 제작·검토하는 스킬입니다. `webd-library`는 그 결과를 프리셋으로 저장하고 편집·재사용하는 스킬입니다. 두 스킬은 같은 플러그인에 들어 있습니다. 현재 버전은 0.1.0 초안입니다.

- **맥락과 방향**은 대상·목표·화면 모드(Persuade / Operate / Read / Experience / Play)와 스타일을 정합니다. 레퍼런스에서 모양·배치·타이포·밀도를 참고하고 색은 프로젝트에서 별도로 정합니다.
- **화면 배치**는 사용자의 핵심 과업 하나와 실제 콘텐츠로 먼저 확인합니다. 배치가 분명하면 한 안으로 진행하고, 사용자가 정보의 우선순위나 조작 흐름을 선택해야 할 때만 같은 콘텐츠로 두 안을 보여 줍니다.
- **컴포넌트 제작과 검토**는 현재 컴포넌트의 구조·동작과 필요한 상태부터 맞춥니다. 자동 검사와 비평으로 대비·넘침·겹침·잘림·위계 문제를 거르고, WebD 스튜디오 편집기에서 사용자가 현재 버전을 확정할 때까지 다듬습니다.
- **화면 조립과 검토**는 확정된 컴포넌트로 전체 작업 흐름을 맞추고 사용자에게 다시 확인받습니다. 사용자 응답이 없으면 **사용자 검토 대기**입니다.

결정이 부딪히면 `접근성 하한선 > 사용자가 고정한 것 > 스타일 사양·DESIGN.md > 사용자 기본 취향의 스타일 축 > AI 티 목록 > 기본값` 순서로 정합니다.

## 설치

### Codex

Codex 플러그인으로 설치하려면 저장소 루트에서 마켓플레이스를 추가한 뒤 설치합니다. 이 명령은 로컬 체크아웃의 `.agents/`를 사용하므로 동기화된 미커밋 스킬 변경도 설치본에 포함됩니다.

```
codex plugin marketplace add .
codex plugin add jbro-webd@jbro-webd
```

Codex 앱에서는 이 저장소를 연 뒤 플러그인 목록에서 `WebD`를 설치할 수도 있습니다. 다른 컴퓨터에서는 저장소를 먼저 받아 로컬 경로에서 위 명령을 실행합니다. 설치한 플러그인에는 `webd`와 `webd-library` 스킬이 함께 들어 있습니다. 수정 후에는 마켓플레이스를 새로 고치고 플러그인을 갱신해야 설치 캐시에 반영됩니다. [OpenAI 공식 플러그인 패키징 문서](https://developers.openai.com/plugins/build/plugins)

저장소를 작업 프로젝트로 연 경우에는 플러그인 설치 없이도 `.agents/skills/`의 두 스킬을 사용할 수 있습니다. 스킬 원본을 고칠 때는 `skills/`를 수정하고 루트에서 `node scripts/sync-codex.mjs`를 실행합니다. 복사본의 파일 목록과 내용은 테스트에서 원본과 비교합니다.

### Claude Code

Claude Code 대화창에서 GitHub 저장소를 마켓플레이스로 추가하고 플러그인을 설치합니다.

```
/plugin marketplace add taku7664/jbro-webd
/plugin install jbro-webd@jbro-webd
```

저장소를 받아 둔 폴더로 시험하려면 `marketplace add` 뒤에 그 폴더 경로를 적습니다. 터미널에서는 `claude plugin marketplace add <경로>`와 `claude plugin install jbro-webd@jbro-webd`로도 됩니다.

스킬만 빠르게 시험하려면 `skills/webd` 폴더를 프로젝트의 `.claude/skills/webd`로 복사해도 됩니다.

## 사용 예

| 작업 | 요청 예시 |
|---|---|
| 화면 제작 | “WebD로 커피 원두 구독 서비스의 랜딩 페이지를 만들어 줘.” |
| 디자인 검토 | “지금 대시보드를 검토해 줘. 휴대폰에서 글자가 잘리거나 조작하기 어려운 곳을 찾아 줘.” |
| 부분 수정 | “가격 표에서 추천 플랜이 먼저 눈에 들어오게 해 줘. 다른 섹션은 그대로 둬.” |
| 프리셋 재사용 | “지난달 저장한 버튼을 보여 줘. 결제 버튼을 편집기로 열어 줘.” |

## 도구

페이지 렌더와 이미지 색 측정은 내부 브라우저에서 먼저 확인합니다. Node 명령에는 추가 패키지가 필요 없습니다. 정적·렌더 검사 명령은 high·medium이 있으면 2, 없으면 0, 사용 오류는 1을 반환합니다.

```
node skills/webd/scripts/detect.mjs <파일 또는 폴더> [--allow 규칙,규칙] [--json]
node skills/webd/scripts/render-check.mjs <파일|URL> [--widths 375,1440] [--scheme light,dark] [--out 폴더]
node skills/webd/scripts/check-style.mjs skills/webd/styles
node skills/webd/scripts/palette.mjs --seed 150 [--chroma muted|balanced|vivid] [--harmony split]
node skills/webd/scripts/dealer.mjs --project <이름> --seed-date 2026-11-09 --mode operate --structure workbench [--pin family=swiss]
node skills/webd/scripts/image-tokens.mjs <이미지> [--crop x,y,w,h] [--at x,y]
node skills/webd/scripts/css-inventory.mjs <파일·폴더>
```

- **detect**: 소스에서 정규식으로 찾을 수 있는 AI 티·접근성·반응형 35규칙. 0건이 "문제 없음"을 뜻하지 않습니다.
- **페이지 검사**는 내부 브라우저에서 `scripts/browser/page-checks.mjs`로 대비·작은 글자·넘침·터치 대상·첫 화면 수치·한글 폰트 후보를 JSON으로 읽습니다. 선택형 **render-check**는 같은 검사에 실제 렌더 폰트·Tab·나가기 경고·화면 캡처를 더합니다. [렌더 검사 절차](skills/webd/reference/verify.md#2-렌더-확인)
- **check-style**: 스타일 사양의 `contrast` 블록으로 대비 계산.
- **palette**: 기준 색상 하나로 OKLCH 12단계 라이트·다크 팔레트와 기능 색. 글자 단계 대비를 자동으로 맞춤.
- **image-tokens**는 로컬 서버의 `skills/webd/tools/image-tokens.html`에 파일을 고르거나 끌어 놓아 면적 순 색·역할 후보·대비를 읽습니다. 영역(`x,y,너비,높이`)과 지점(`x,y`)을 넣고 결과 JSON을 복사할 수 있습니다. 헤드리스 명령도 같은 계산을 사용합니다.
- **css-inventory**: HTML `<style>`·`style=""`·CSS 파일에서 색·글자 크기·간격·반경·그림자·굵기·행간·시간 값을 세고, 토큰 밖 색, 4px 격자 밖 간격, 거의 같은 글자 크기를 짚습니다.
- **dealer**: 방향 후보마다 계열·빌린 축·구성 방식·색상·시그니처를 시드로 나눠 줌. 사용자 고정 축은 `--pin`, AI 티 조합은 나눠 주지 않음. `--mode`·`--structure`를 주면 화면에 안 맞는 패(도구 화면의 포스터 구성 등)를 뺌.

저장소 루트에서 아래 명령을 실행하고 출력된 로컬 주소를 내부 브라우저에서 엽니다. 도구에 필요한 세 파일만 제공하며 사용 후 Ctrl+C로 종료합니다.

```
node skills/webd/tools/serve-image-tokens.mjs
```

## WebD 스튜디오

문서는 라이브러리(기본 `~/.webd/studio`, `WEBD_STUDIO` 또는 `--lib`) 바로 아래의 `.jwebd` 파일이고, 폴더는 홈에서 만드는 가상 폴더입니다. 예전 프리셋 보관함(`~/.webd/library`)은 `import`로 옮깁니다. 사용법과 명령은 [webd-library 스킬](skills/webd-library/SKILL.md)과 [명령 참조](skills/webd-library/reference/cli.md)에 있습니다.

```
node skills/webd-library/scripts/library.mjs open                 # 홈 (Ctrl+C로 닫음)
node skills/webd-library/scripts/library.mjs open <문서.jwebd>    # 그 문서의 편집기
node skills/webd-library/scripts/library.mjs import --dry-run     # 예전 보관함에서 옮길 것 보기
```

Windows에서는 [webd-studio.cmd](webd-studio.cmd), Claude Code에서는 `/jbro-webd:studio`로도 홈을 엽니다.

## 구조

<details>
<summary>저장소 폴더와 파일 용도</summary>

```
.agents/skills/         Codex가 찾는 동기화 복사본
.agents/plugin.json     Codex 플러그인 정보
.agents/plugins/
  marketplace.json   Codex의 저장소 마켓플레이스
.claude-plugin/
  plugin.json          플러그인 정보
  marketplace.json     마켓플레이스로 추가할 때 읽는 목록
skills/webd/
  SKILL.md             길잡이: 우선순위, 명령표, 새 작업 흐름, 요청별 진입점, 도구
  reference/
    context.md         맥락 잡기, PRODUCT.md 작성
    modes.md           화면 모드 5개 (Persuade·Operate·Read·Experience·Play)
    structure.md       화면 구조 판단: 일곱 질문 → 꼭 넣을 것, 작업대형 골격, 페이지형 쏠림 점검
    visual-quality.md  미감 기준: 기준 제품, 색 전략, 위계 순서, 선·상자 줄이기, 다른 눈의 비평
    direction.md       방향 정하기 경로 A–D, DESIGN.md 잠금
    archetypes.md      아키타입 12, 미학 계열 12, 리믹스 규칙, register 다이얼, 시그니처
    industries.md      업종 22개의 지킬 것·흔한 기본값·위험
    build.md           컴포넌트별 제작·편집기 검토·화면 조립
    craft-floor.md     품질 하한선 (UI 수정 직전에만 읽음)
    ai-tells.md        AI 티 목록
    verify.md          검증과 수정 스펙
    foundations/       기초 지식: typography, hangul, color, layout, motion, interaction,
                       responsive, ux-writing, usability, data-viz, ethics, design-systems
    ops/               작업 명령: critique, audit, polish, harden, onboard, optimize, shape,
                       refine(typeset·layout·colorize·animate·clarify·adapt),
                       intensity(bolder·quieter·distill·delight·overdrive), system(extract·document)
    surfaces/          구조 질문에 미리 답한 예시: landing, pricing, dashboard, forms, docs, portfolio, states, game(게임 UI)
  scripts/
    detect.mjs         정적 검출기 35규칙
    browser/          페이지 검사와 공용 이미지 계산 모듈
    render-check.mjs   선택형 렌더 검사 (Chrome·Edge 헤드리스, Node 22+)
    check-style.mjs    스타일 사양 대비 계산
    palette.mjs        OKLCH 12단계 팔레트, 대비 자동 보정
    dealer.mjs         방향 후보를 시드로 나눠 주는 딜러
    image-tokens.mjs   레퍼런스 이미지의 색을 실제 픽셀로 측정 (경로 B)
    css-inventory.mjs  CSS에 쓰인 값을 세어 토큰 후보·흩어진 값 표시 (경로 D, audit)
  tools/               브라우저 이미지 색 측정 도구
  styles/              고정 팔레트 사양 20종, 레퍼런스 기반 게임 사양 4종, INDEX.md, _template.md
  taste/               사용자 기본 취향의 스타일 축: web.md, game.md
  templates/
    PRODUCT.md
    DESIGN.md
skills/webd-library/
  SKILL.md             길잡이: 할 일별 기능 문서, 작업 선택
  features/            기능별 코드와 안내: document, import, edit·editor, tokens, components, layout, system 등
  workflows/           등록 단위와 저장 위치
  reference/cli.md     명령 참조
  scripts/             library.mjs(명령 분기), home-server.mjs(홈), editor-server.mjs(편집기)
  server/              편집기 HTTP 처리
  ui/                  홈·편집기 화면
  vendor/studio/       jbro-studio 공용 UI kit와 도구 사본
docs/
  sources.md           참고 자료와 차용 범위
  studio/              WebD 스튜디오 개발 안내(기능별 코드와 검사)
tests/                 node --test 로 실행하는 검출기·렌더 검사·팔레트·딜러·라이브러리·편집기 테스트
```

SKILL.md는 짧게 두고, 단계별 파일은 그 단계에서만 읽습니다. 스타일 파일도 지정된 하나만 읽습니다.

</details>

## 테스트

```
node --test tests/*.test.mjs
```

Node 22 이상에서 실행합니다. 헤드리스 브라우저가 필요한 테스트는 Chrome·Edge·Chromium을 찾지 못하면 건너뜁니다. 이미지 색 계산과 복사본 동기화 테스트는 브라우저 없이 실행합니다.

## 아직 없는 것

- 실제 프로젝트에서의 검증 결과 (지금까지는 가상 페이지 7개로만 시험)
- Claude Code 플러그인으로 설치한 상태에서 스킬·명령 호출 확인
- 사용자와 게임 컴포넌트를 WebD 스튜디오 편집기로 다듬고 확정한 실사용 기록

## 참고

[docs/sources.md](docs/sources.md)

## 라이선스

[MIT](LICENSE). 함께 들어 있는 외부 아이콘의 라이선스는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 있습니다.
