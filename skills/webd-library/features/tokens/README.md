# 디자인 토큰

라이브러리 전체가 쓰는 DTCG 토큰을 만들고 고치고, 문서 CSS 값을 토큰으로 정리합니다. 편집기 토큰 탭과 CLI `tokens`가 같은 계산을 씁니다. 해석 코드는 `vendor/studio/tools/tokens/`입니다.

- **원본**: `<라이브러리>/tokens/`의 `*.tokens.json`·`webd.resolver.json`, 허용 값은 `webd.lint.json`입니다.
- **문서에 남는 것**: 저장하면 문서 `<head>` 맨 앞에 `<style data-webd-tokens>`가 들어가 라이브러리 밖에서도 같은 모양입니다. 문서 자체 `:root`에 같은 이름이 있으면 문서 값이 이깁니다.

[CLI 토큰 명령](../../reference/cli.md#디자인-토큰)
