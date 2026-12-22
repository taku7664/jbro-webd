# 프로젝트 디자인 토큰

프로젝트 전체가 쓰는 DTCG 토큰을 만들고 고치고, 문서 CSS 값을 토큰으로 정리합니다. 편집기 토큰 탭과 CLI `tokens`가 같은 계산을 씁니다. 해석 규칙은 jbro-studio 플러그인 `tools/tokens/README.md`에 있습니다.

- **원본**: `<프로젝트>/WebD/tokens/`의 `*.tokens.json`·`webd.resolver.json`, 허용 값은 `webd.lint.json`입니다.
- **문서에 남는 것**: 저장하면 문서 `<head>` 맨 앞에 `<style data-webd-tokens>`가 들어가 프로젝트 밖에서도 같은 모양입니다. 문서 자체 `:root`에 같은 이름이 있으면 문서 값이 이깁니다.

[CLI 토큰 명령](../../reference/cli.md#디자인-토큰)
