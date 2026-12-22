// 반응형 프레임: 브레이크포인트 토큰에서 폭을 읽고, 프레임 문서에 기준 경로와 토큰·컴포넌트 CSS를 붙인다.
import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_BREAKPOINTS, breakpoints, frameDocument} from "../skills/webd-library/ui/responsive-frames.mjs";

test("브레이크포인트: breakpoint.* px 토큰을 폭 순서로, 없으면 375·768·1440", () => {
  assert.deepEqual(
      breakpoints([
        {path: "breakpoint.lg", css: "1440px"}, {path: "breakpoint.md", css: "820px"},
        {path: "breakpoint.rem", css: "40rem"}, {path: "space.4", css: "16px"}
      ]),
      [{name: "md", width: 820}, {name: "lg", width: 1440}]);
  assert.deepEqual(breakpoints(undefined).map(b => b.width), DEFAULT_BREAKPOINTS);
});

test("프레임 문서: <head> 바로 뒤에 기준 경로와 토큰·컴포넌트 CSS를 넣는다", () => {
  const html = "<!doctype html><html><head><title>t</title></head><body><img src=\"a.png\"></body></html>";
  const doc =
      frameDocument(html, {base: "/lib/x/", tokens: "@layer webd-tokens{}", components: "@layer webd-components{}"});
  assert.equal(
      doc,
      "<!doctype html><html><head><base href=\"/lib/x/\"><style>@layer webd-tokens{}</style>" +
          "<style>@layer webd-components{}</style><title>t</title></head><body><img src=\"a.png\"></body></html>");
  assert.match(frameDocument("<p>조각</p>", {base: "/"}), /^<base href="\/"><style><\/style><style><\/style><p>/);
});
