# 컴포넌트 검토와 프리셋

## 새 작업에서 컴포넌트 검토

1. 컴포넌트 하나를 단독 HTML로 만든 뒤 자동 검사와 비평으로 명백한 결함을 고칩니다(jbro-webd 디자인 스킬이 설치돼 있으면 그 검사도 씁니다).
2. [저장 명령](../../save/workflows/save-document.md)으로 컴포넌트를 저장합니다. 저장은 검토를 위한 스냅샷입니다.
3. [편집기로 엽니다](../../edit/workflows/edit-document.md). 사용자와 함께 화면을 보며 조정합니다. 사용자에게서 말로 받은 수정은 `save-file`로 반영합니다.
4. 사용자가 확인한 버전과 파일 경로를 기록한 뒤 다음 컴포넌트로 넘어갑니다. 사용자가 없으면 **사용자 검토 대기**로 남깁니다. 화면에는 확정된 컴포넌트만 조립하고 화면 자체도 별도로 검토받습니다.

## 프리셋 지침

기존 프리셋을 열어 새 요소를 만들거나 수정·검수할 때, 새 대화에서도 먼저 `guidelines show <파일>`을 실행합니다. 반환된 `guidelines.text`와 지정된 레퍼런스의 메모를 읽습니다. 등록한 사진은 `guidelines example <파일> --ref <예시 ID> --out <새 파일>`로 꺼내 직접 봅니다. HTML 예시는 `--out` 없이 부르면 당시 문서와 요소 위치를 바로 읽습니다. 제작·검수·프롬프트·인계에 그 프리셋의 현재 기준을 적용합니다.

- 반복 피드백을 발견하면 적용 범위와 저장할 문장을 제안합니다. 응답 대기나 거절은 쓰기 동작이 없습니다. 사용자가 승인하면 제안할 때 읽은 판을 기준으로 한 번 저장합니다.
- “기억해”, “앞으로 이렇게 해”는 즉시 반영합니다. 기존 문장에서 바뀐 부분을 수정하고 중복을 피합니다. “이 버튼만”은 이번 작업에만 적용합니다. 원문 보존을 요청받은 문장은 줄바꿈까지 유지합니다.
- 오른쪽 **지침** 탭에서 사용자가 직접 저장한 문장이 현재 기준입니다. CLI는 `show`의 `revision`을 쓰기 명령에 전달합니다. 충돌(409)이면 최신 문장을 다시 읽어 조정합니다. 이전 초안에 새 revision만 붙여 재전송하지 않습니다.

아래 예시는 `node "<도구 루트>/scripts/library.mjs"` 뒤에 붙입니다. 각 쓰기의 반환값에 다음 `revision`이 있습니다.

```text
guidelines show WebD/기록실.jwebd
guidelines set WebD/기록실.jwebd --file "작업 지침.txt" --revision <현재revision>
guidelines photo WebD/기록실.jwebd --file "종이.jpg" --note "종이 질감만 참고" --revision <현재revision>
guidelines note WebD/기록실.jwebd --ref <ref-id> --note "작은 본문에 질감 제외" --revision <현재revision>
guidelines pin WebD/기록실.jwebd --target button:1 --base-hash <HTML해시> --label "보상 버튼" --note "금속 테두리" --revision <현재revision>
guidelines pin WebD/기록실.jwebd --version <구버전파일명> --note "이 시점의 배치" --revision <현재revision>
guidelines example WebD/기록실.jwebd --ref <ref-id> [--out <새 파일>]
guidelines remove WebD/기록실.jwebd --ref <ref-id> --revision <현재revision>
guidelines show WebD/기록실.jwebd --version current
guidelines show WebD/기록실.jwebd --version <구버전파일명>
guidelines restore WebD/기록실.jwebd --version <구버전파일명> --revision <liveRevision> --snapshot <당시revision>
```

`comments targets WebD/기록실.jwebd`에서 현재 저장된 요소 ID와 HTML 해시를 얻습니다. 사진은 PNG·JPEG·WebP·GIF를 받고 크기 한도는 없습니다. 편집기 저장도 크기 한도가 없습니다(그림·글꼴을 박은 HTML도 그대로 저장). 현재 지침에서 사진을 제거해도 이전 저장본에서 열 수 있습니다. `--version current`는 현재 HTML을 **저장했을 당시**의 지침입니다. 기록 없는 구버전의 `guidelines` 값은 `null`입니다. HTML 복원은 현재 지침을 유지하고, **당시 지침 복원**은 문장과 레퍼런스만 되돌립니다. 지침만 저장해도 HTML 버전은 늘지 않습니다.
