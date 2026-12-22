// body·html 배경 그림 경고: 저장할 때 알리고 막지는 않는다(엔진으로 넘어가지 않으므로 화면 요소로 옮기게).
import {test} from "node:test";
import assert from "node:assert/strict";
import {bodyDecorWarnings} from "../skills/webd-library/features/document/body-decor.mjs";

const doc = (css, bodyAttr = "") =>
    `<!doctype html><html><head><style>${css}</style></head><body${bodyAttr}><main></main></body></html>`;

test("body·html·:root 배경 그림은 경고, 배경색·다른 요소는 경고 없음", () => {
  // data URL 안의 ;·{} 때문에 규칙이 깨지지 않는다(잿빛 서약 장비 구성과 같은 꼴)
  assert.equal(
      bodyDecorWarnings(
          doc(`body,.oath-detail:before{background-image:linear-gradient(#000,#111),url("data:image/png;base64,AA{}==")}body{background-size:cover}`))
          .length,
      1);
  assert.match(bodyDecorWarnings(doc(`html{background:url(a.png) center}`))[0], /^html /);
  assert.equal(
      bodyDecorWarnings(doc(`@media (min-width:600px){body.dark{background:radial-gradient(#000,#111)}}`)).length, 1);
  assert.equal(
      bodyDecorWarnings(doc(`p{color:red}`, ` style="background-image:url(x.png)"`)).length, 1, "body 인라인 style");
  assert.deepEqual(bodyDecorWarnings(doc(`body{background:#101615;color:#eee}`)), [], "배경색만");
  assert.deepEqual(
      bodyDecorWarnings(doc(`body .panel{background-image:url(a.png)}main{background:linear-gradient(#000,#111)}`)), [],
      "body 안 요소");
  assert.deepEqual(bodyDecorWarnings(doc(`/* body{background:url(a.png)} */`)), [], "주석");
});
