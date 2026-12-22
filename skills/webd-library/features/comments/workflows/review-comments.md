# 코멘트와 버전 관리

## 편집기 코멘트에 바로 답하기(Claude 채널)

편집기에서 요소를 우클릭하거나 Ctrl+Alt+M을 누르면 요소 옆에 코멘트 창이 뜹니다. 사용자가 Claude Code를 WebD 채널로 띄워 두면 창에 단 코멘트가 그 세션에 바로 들어갑니다. 채널은 리서치 프리뷰라 대화형 세션에서만 받습니다.

```
claude --dangerously-load-development-channels plugin:jbro-webd@jbro-webd
```

코멘트는 `<channel source="webd" doc=… thread=…>`로 옵니다. 터미널이 아니라 코멘트로 답합니다. `webd_comment_show`로 스레드와 편집용 HTML 파일을 받고(편집기에 "AI가 답하는 중"이 뜸), 질문이면 `webd_comment_reply`, 수정이면 그 파일을 고쳐 `webd_comment_apply`로 적용합니다. 채널 없이도 같은 도구로 열린 편집기의 코멘트를 처리할 수 있습니다. CLI에서 화면을 바꾸지 않는 답은 `comments reply <파일> --thread <스레드ID> --text "답"`입니다.

## 요소별·문서 전체 코멘트 처리와 버전 관리

코멘트 탭에서 Ctrl/Cmd+클릭으로 여러 대상을 고릅니다. 캔버스에 코멘트 마커가 없으면 끌기 선택으로도 고릅니다(마커가 있으면 끌기는 코멘트를 고름). 계층의 Shift+클릭은 범위 선택입니다. 한 스레드의 기본 대상과 `additionalTargets`에 담긴 나머지 요소를 함께 확인합니다.

요소를 고르지 않고 작성하면 **문서 전체** 코멘트가 됩니다. 요소를 고른 상태에서도 작성 칸의 문서 아이콘(**문서 전체에 달기**)을 켜면 문서 전체에 답니다. 저장 형식은 `"scope": "document"`, `"label": "문서 전체"`이고 `anchor`·`target`이 없습니다. `scope`가 없는 예전 스레드는 모두 요소 코멘트입니다. 문서 전체 코멘트의 마커는 캔버스 왼쪽 위에 서고, 코멘트 필터(깔때기)에서 **전체 / 선택한 요소만 / 문서 전체만**을 고릅니다. 문서 전체 코멘트는 요소에 다시 연결(`rebind`)하지 않습니다.

사용자는 편집기 코멘트 탭에서 요소를 선택해 의견을 모읍니다. 코멘트를 일괄 처리해 달라고 요청받으면 다음 순서로 작업합니다. 아래 명령은 `node "<도구 루트>/scripts/library.mjs"` 뒤에 붙이고 `<파일>`은 `.jwebd` 경로입니다. 편집기에서 단 코멘트는 사용자가 저장(Ctrl+S)해야 파일에 들어가므로, 목록이 비어 있으면 저장했는지 먼저 묻습니다.

1. `comments list <파일> --state pending --order asc`로 미처리 목록을 읽습니다. `open`은 미처리와 확인 대기, `waiting`은 확인 대기, `closed`는 닫힌 스레드입니다. 정렬 기준은 최근 활동 시각이며 기본은 내림차순입니다. `--target button:2`처럼 요소별 조회도 가능합니다. `--scope document`는 문서 전체 코멘트만, `--scope element`는 요소 코멘트만 읽습니다.
2. `comments show <파일> --thread <스레드ID>`로 요청과 기존 답글을 읽고 그때 받은 `hash`와 `thread.revision`을 함께 보관합니다. 응답의 `editingHtml`을 별도 HTML 파일로 편집합니다. 이 편집용 원문에는 연결할 요소 식별자가 들어 있습니다. 이동·이름 변경 시 유지하고 복제본에서는 제거합니다.
3. `comments apply <파일> --thread <스레드ID> --base-hash <읽은해시> --revision <읽은revision> --file <수정.html> --text "무엇을 바꿨는지"`로 적용합니다. 성공할 때 새 버전과 답글이 함께 남고, 열려 있는 편집기도 새 내용으로 바뀝니다. 문서나 스레드가 바뀌었다는 충돌이 반환되면 최신 요청을 다시 읽고 수정본을 재검토합니다. 기존 수정본에 최신 번호만 붙여 재시도하지 않습니다.
4. 완료된 건은 열린 스레드의 확인 대기로 남깁니다. 사용자는 편집기에서 변경 내역과 같은 창의 변경 전후 비교를 검토하고 추가 요청하거나 직접 닫습니다. AI가 스레드를 닫지 않습니다. CLI에서 사용자는 `comments request <파일> --thread <스레드ID> --text "추가 요청"`, `comments close <파일> --thread <스레드ID>`, `comments reopen <파일> --thread <스레드ID>`를 쓸 수 있습니다.
5. CLI로 새 의견을 남기려면 `comments targets <파일>`에서 대상과 해시를 확인하고 `comments add <파일> --target button:2 --base-hash <해시> --text "좌우 여백을 줄여 주세요"`를 사용합니다. 작성 시 위치·현재 판·스냅샷은 별도로 보관하고 실제 편집을 저장할 때 요소 식별자를 반영합니다. 외부 변경으로 위치가 모호하면 사용자가 현재 요소를 선택해 다시 연결합니다. CLI에서는 `comments rebind <파일> --thread <스레드ID> --target button:2 --base-hash <현재해시>`를 사용합니다. 특정 요소가 아닌 의견은 `comments add <파일> --scope document --text "전체 톤을 낮춰 주세요"`로 남깁니다(`--target`과 함께 쓰면 종료 코드 1). 문서 전체 코멘트의 `apply`·`request`·`close`·`reopen`은 요소 코멘트와 같습니다. 문서 전체 코멘트는 특정 요소가 아니라 문서 전체를 기준으로 고칩니다.

편집기에서 변경을 저장할 때는 덮어쓰기와 새 버전 중 선택합니다. CLI `save-file <파일> --file <수정.html> --base-hash <해시>`는 새 버전을 만들며 사용자가 현재 버전에 덮어쓰도록 지정한 경우 `--mode overwrite`를 붙입니다. 버전 탭과 다음 CLI 명령으로 저장본을 관리합니다.

- `versions list <파일>`로 현재 저장 시각, 총수, 구버전 파일명을 조회합니다. `versions show <파일> --version <파일명>`으로 해당 HTML을 읽습니다.
- `versions delete <파일> --version <파일명>`으로 지정한 구버전 하나를 삭제합니다.
- `versions prune <파일>`는 **현재 버전 1개를 포함해 최신 20개**를 남기고 더 오래된 구버전을 정리합니다. 사용자가 정리를 요청할 때 실행합니다. 개별 삭제와 일괄 정리 후에도 코멘트의 비교 화면은 열 수 있습니다.
