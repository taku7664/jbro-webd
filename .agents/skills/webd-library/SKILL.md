---
name: webd-library
description: 웹 화면과 컴포넌트를 순수 HTML·CSS로 저장하고, 디자인 토큰과 컴포넌트 마스터로 디자인 시스템을 세우는 WebD 스튜디오입니다. "이 부분 라이브러리에 저장해 줘", "저장한 컴포넌트 보여 줘", "라이브러리 목록", "편집기로 열어 줘", "토큰 만들어 줘", "이 색들 토큰으로 정리해", "컴포넌트로 만들어", "디자인 시스템 뽑아 줘", "예전 보관함 가져와", "webd 라이브러리" 같은 요청에 씁니다. Use to save a UI part as a reusable .jwebd document, browse it in virtual folders, edit its CSS and layout live in the browser, manage DTCG design tokens and component masters, and build a design system (CSS variables, Tailwind theme, DTCG, DESIGN.md, style guide).
---

# WebD 스튜디오

웹 화면과 컴포넌트를 순수 HTML·CSS `.jwebd` 문서로 라이브러리에 모으고, 라이브러리 전체가 함께 쓰는 디자인 토큰과 컴포넌트로 디자인 시스템을 세웁니다. 문서는 라이브러리 바로 아래에 두고 폴더는 가상 폴더로 나눕니다. [저장 위치](workflows/set-up.md#저장-위치)

명령은 `node "<스킬 폴더>/scripts/library.mjs" <명령> [옵션]`입니다. `<스킬 폴더>`는 이 `SKILL.md`가 있는 폴더이고 Node 22 이상이 필요합니다. 모든 명령은 `--json`을 받습니다. [명령 참조](reference/cli.md)

| 할 일 | 시작할 곳 |
|---|---|
| 문서를 저장하고 찾고 가상 폴더로 나누기 | [라이브러리 문서](features/document/README.md) |
| 예전 보관함(`~/.webd/library`)이나 다른 라이브러리에서 복사 | [프리셋 가져오기](features/import/README.md) |
| CSS·계층을 편집하고 변경 사항 검토 | [편집기](features/editor/README.md) |
| 디자인 토큰 만들기·고치기, 문서 값을 토큰으로 정리 | [디자인 토큰](features/tokens/README.md) |
| 문서를 넘나드는 컴포넌트 마스터·인스턴스, 변형 매트릭스 | [컴포넌트](features/components/README.md) |
| 오토 레이아웃식 배치 편집, 격자 트랙, 섹션 블록 | [레이아웃](features/layout/README.md) |
| 토큰 CSS·Tailwind·DTCG·DESIGN.md·스타일가이드·컴포넌트 조각 출력 | [디자인 시스템 출력](features/system/README.md) |

## 작업 선택

- 화면을 열어 달라는 요청은 `open`(홈) 또는 `open <문서.jwebd>`(그 편집기)를 **백그라운드로** 실행합니다. 서버가 사용자 브라우저를 직접 엽니다. 출력의 "WebD 스튜디오:" 줄만 확인하고 주소의 토큰(`?t=` 뒤)은 대화에 옮기지 않습니다. 열기만 요청했다면 파일을 만들지 않습니다.
- 새 작업에서는 [등록 단위](workflows/set-up.md)와 [컴포넌트 검토](features/guidelines/workflows/set-guidelines.md)를 먼저 확인합니다. 기존 작업은 아래에서 해당 절차만 고릅니다.
- 다시 쓰기("저장한 ○○ 가져와")는 [다시 쓰기](reference/cli.md#다시-쓰기)를 따릅니다.

[라이브러리 문서](features/document/README.md) · [가져오기](features/import/README.md) · [저장](features/save/README.md) · [CSS 수정](features/edit/README.md) · [코멘트](features/comments/README.md) · [컴포넌트 검토](features/guidelines/README.md)
