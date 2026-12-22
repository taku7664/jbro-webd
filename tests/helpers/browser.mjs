// browser.mjs — 브라우저 검사용. 헤드리스 Chrome·Edge 실행과 CDP 연결은 jbro-studio 공용 도구(tools/browser)를 셸 폴더에서 불러온다.
import {studioModule} from "../../skills/webd-library/scripts/studio-link.mjs";

const browser = await studioModule("tools/browser/browser.mjs");
export const {findBrowser, launch, newPage, connect} = browser;
