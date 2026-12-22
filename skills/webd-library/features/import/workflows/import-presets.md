# 프리셋을 라이브러리로 가져오기

1. 무엇이 어디로 복사될지 먼저 봅니다. 파일을 쓰지 않습니다.

   ```
   node "<도구 루트>/scripts/library.mjs" import [<라이브러리>] --dry-run --json
   ```

2. 사용자가 고른 범위만 가져옵니다.

   ```
   node "<도구 루트>/scripts/library.mjs" import [<라이브러리>] --folder "웹/요금제" --json
   node "<도구 루트>/scripts/library.mjs" import [<라이브러리>] --items <ID>,<ID> --json
   node "<도구 루트>/scripts/library.mjs" import [<라이브러리>] --from <다른 라이브러리> --json
   ```

3. 결과의 `imported[].notes`(바뀐 점)와 `skipped[].reason`(건너뛴 이유)을 사용자에게 알립니다.

| 인자 | 뜻 |
|---|---|
| `<라이브러리>` | 라이브러리 폴더. 빼면 기본 라이브러리(`WEBD_STUDIO`, 없으면 `~/.webd/studio`) |
| `--from` | 보관함 폴더나 다른 라이브러리. 빼면 예전 보관함(`WEBD_LIBRARY`, 없으면 `~/.webd/library`) |
| `--folder` | 그 폴더와 하위 폴더만 |
| `--items` | 목록의 `id`만 |

`--json` 결과는 `{ imported: [{ id, name, path, notes }], skipped: [{ id, name, reason }], canceled }`입니다. 하나도 가져오지 못했거나 취소하면 종료 코드 2입니다. 다시 실행하면 이미 있는 파일은 건너뜁니다. 문서는 라이브러리 바로 아래에 오고, 보관함 폴더는 같은 이름의 가상 폴더가 됩니다.
