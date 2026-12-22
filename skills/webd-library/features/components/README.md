# 컴포넌트

문서를 넘나드는 컴포넌트 마스터·인스턴스와 변형을 다룹니다. 편집기 삽입 탭과 CLI `components`가 같은 계산을 씁니다.

- **마스터**: 본문 첫 요소에 `data-webd-master="이름"`을 단 `.jwebd`입니다. 그 문서의 `<style>`이 컴포넌트 CSS이고, 새로 만들면 `<라이브러리>/components/<이름>.jwebd`에 둡니다.
- **변형·슬롯**: `data-webd-variants="size: sm|lg; intent: primary|neutral"`(첫 값이 기본), 인스턴스는 `data-size="lg"`, 바꿔 끼울 자리는 `data-webd-slot="이름"`입니다.
- **인스턴스**: `data-webd-component="이름"`입니다. 저장하면 쓰는 마스터 CSS가 `<style data-webd-components>@layer webd-components{…}`로 들어갑니다.

[CLI 컴포넌트 명령](../../reference/cli.md#컴포넌트) · [토큰](../tokens/README.md)
