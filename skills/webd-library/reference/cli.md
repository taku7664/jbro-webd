# 명령줄로 전부 하기

편집기에서 하는 일은 모두 명령줄로도 됩니다. 에이전트는 화면을 띄우지 않고 이 명령들로 일할 수 있습니다. 모든 명령은 `--json`을 받아 결과를 JSON으로 stdout에 쓰고, 실패하면 `{"error","code"}`를 stderr에 씁니다. 종료 코드는 0 성공 · 1 사용 오류 · 2 그 밖의 실패 · 3 대상 없음입니다.

아래 `<파일>`은 `.jwebd` 경로이고 `<라이브러리>`는 라이브러리 폴더 또는 그 안의 파일입니다. `<라이브러리>`를 빼면 기본 라이브러리(`WEBD_STUDIO`, 없으면 `~/.webd/studio`)를 씁니다. 바뀐 내용은 그 파일에 바로 저장합니다.

| 하는 일 | 명령 (`node "<도구 루트>/scripts/library.mjs" …`) |
|---|---|
| 찾기·보기 | `list [<라이브러리\|폴더>] [--q 검색어] [--kind …] [--category …] [--tag …] [--sort created\|updated\|name\|category] [--order asc\|desc] [--since YYYY-MM-DD] [--until …]`, `show <파일>` |
| 라이브러리로 가져오기 | `import [<라이브러리>] [--from <보관함\|라이브러리>] [--folder <폴더>] [--items <ID>,<ID>] [--dry-run]` [가져오기 작업](../features/import/workflows/import-presets.md) |
| 버전 | `versions list\|show\|delete\|prune <파일>`, `restore <파일> --file <버전 파일>` |
| 지침·코멘트·테마 | `guidelines …`, `comments …`, `theme list\|show\|set` |
| 가상 폴더 | `folder list [<라이브러리>]`, `folder add\|remove <폴더>`, `folder rename <폴더> <새 폴더>`, `folder move <파일…> <폴더>`(`""`는 맨 위) |

가상 폴더는 `<라이브러리>/.folders.json` 한 파일이고 홈 화면과 같은 값입니다. 폴더 작업은 문서 파일을 옮기지 않습니다. 이름 바꾸기·복제·휴지통(`<라이브러리>/.trash/`)은 홈 화면에서 합니다.

## 라이브러리 문서와 HTML 변환

`open [<라이브러리>]`은 홈을, `open <파일>`은 그 문서의 편집기를 브라우저로 엽니다. 서버는 Ctrl+C까지 돌고, 주소의 토큰은 보고나 로그에 옮기지 않습니다. 저장 전에는 파일을 만들지 않습니다. 저장하거나 변환 파일을 만들어 달라는 요청에만 아래 쓰기 명령을 사용합니다. 원본 HTML을 덮지 않습니다. 정적 HTML과 같은 폴더 아래의 CSS·그림·폰트를 지원합니다. 실행 코드와 외부 문서가 있으면 변환을 중지하고 이유를 알립니다. [입력 제한](../features/document/README.md#가져올-수-있는-자료)

| 명령 | 동작 |
| --- | --- |
| `open [<라이브러리>\|<파일>] [--port <번호>] [--no-open]` | 홈 또는 문서 편집기를 엽니다. `--json`이면 `{url, lib, editor?}`. |
| `blank <출력.jwebd>` | 빈 문서를 만듭니다. 같은 이름이 있거나 폴더가 없으면 중단합니다. |
| `new <입력.html> <출력.jwebd> [--kind …] [--tags …] [--viewport 600x240]` | 원본을 유지하고 문서를 새로 만듭니다. [저장할 때 적는 값](../features/save/workflows/save-document.md) |
| `file-info <파일.jwebd>` | 문서 정보와 변경 확인용 해시를 읽습니다. |
| `save-file <파일.jwebd> --file <수정.html> --base-hash <해시> [--mode new\|overwrite]` | 조회한 판과 다르면 멈추고 변경 사항을 확인합니다. 기본값 `new`는 변경 전 HTML을 이력에 남기며 `overwrite`는 남기지 않습니다. |
| `save-as <원본.jwebd> <사본.jwebd>` | 새 이름으로 복사합니다. |
| `html <파일.jwebd> [--out <출력.html>]` | 현재 HTML을 읽거나 새 파일로 추출합니다. |

## 디자인 토큰

`<대상>`은 라이브러리 또는 `.jwebd`입니다. 토큰 파일이 깨졌으면 아무 문서도 바꾸지 않고 종료 코드 2입니다. [토큰](../features/tokens/README.md)

| 명령 | 동작 |
| --- | --- |
| `tokens show\|css\|check\|table [<라이브러리>] [--mode <모드>]` | 해석 값·CSS·문제(있으면 2)·모드별 값과 쓰는 곳 |
| `tokens init [<라이브러리>] [--seed <#hex\|색상각>] [--chroma muted\|balanced\|vivid]` | 빈 토큰 폴더에 시작 토큰(라이트·다크) |
| `tokens set\|add\|delete\|rename <라이브러리> <경로> …` | 고치기. 쓰는 곳이 있으면 지우지 않고, 이름을 바꾸면 별칭과 문서 `var()`를 함께 고칩니다. 그사이 파일이 바뀌면 멈춥니다. |
| `tokens sync [<라이브러리>] [--dry-run]` | 문서마다 토큰 블록만 바꾸고 이전 내용은 버전으로 |
| `tokens lint <대상>` · `tokens fix <대상> --exact [--dry-run]` | 토큰 밖 값(있거나 정리할 `:root` 변수가 있으면 2) · 같은 값만 `var()`로 |
| `tokens allow <라이브러리> <값>` · `tokens adopt <대상> [--dry-run]` | 허용 값 더하기 · 문서 `:root` 변수를 라이브러리 토큰으로 |
| `tokens extract <대상> [--image 파일.png] [--apply [--only 경로,…] [--dry-run]]` | 비슷한 값 묶음을 토큰 후보로, 승인하면 더하고 `var()`로 |

## 컴포넌트

[컴포넌트](../features/components/README.md)

| 명령 | 동작 |
| --- | --- |
| `components list [<라이브러리>]` | 마스터(변형 축·슬롯)와 쓰는 곳 |
| `components check [<라이브러리>]` | 마스터 없는 인스턴스·겹친 이름·달라진 인스턴스(있으면 2) |
| `components sync <라이브러리\|문서> [--dry-run]` | 인스턴스를 마스터에 맞춰 새 버전 저장. 변형 속성·슬롯 내용·`id`·`style`·`aria-*`·`data-*`·추가 클래스는 남깁니다. |
| `components matrix <라이브러리> <이름> [--out 파일.html]` | 변형 × 상태 표 |

## 섹션 블록

`blocks list`, `blocks html <ID>`, `blocks add <문서> <ID> [--dry-run]`(본문 끝에 넣고 새 버전 저장). [레이아웃](../features/layout/README.md)

## 시스템 출력

`system build [<라이브러리>] [--out 폴더] [--dry-run]`. 기본 출력은 `<라이브러리>/system/`입니다. 토큰 파일이 없으면 3, 읽지 못하면 2입니다. 출력 폴더의 `.webd-system.json`에 기록된 그대로인 파일만 덮어쓰고, 기록에 없거나 손으로 고친 같은 이름 파일이 있으면 아무것도 쓰지 않고 2입니다. [디자인 시스템 출력](../features/system/README.md)

## 다시 쓰기

"저장한 ○○ 가져와"라고 하면 `list [<라이브러리>] --q <검색어>`로 찾고, 후보가 여럿이면 보여 주고 고르게 합니다. 다른 라이브러리나 예전 보관함에 있으면 [가져오기](../features/import/README.md)로 복사합니다. `html <파일>`로 읽어 다음과 같이 옮기고 무엇을 바꿨는지 보고합니다.

- 지금 프로젝트에 `DESIGN.md`가 있으면 **토큰을 그 값으로 바꿉니다.** 원래 모습 그대로 쓰라고 하면 그대로 둡니다.
- 프로젝트 스택에 맞게 바꿉니다(HTML → JSX의 `className`, 컴포넌트 파일 분리 등).
- 기존 클래스·변수와 이름이 겹치는지 확인합니다.
