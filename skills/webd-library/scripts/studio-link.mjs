// studio-link.mjs — WebD 스튜디오가 쓰는 공용 부품(테마·UI kit, 문서 저장 형식, 토큰 도구, 로컬 서버)의 위치.
// jbro-studio에서 가져온 사본이 vendor/studio에 있다. 다른 플러그인이 없어도 혼자 돈다.
import {dirname, join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const vendor = resolve(dirname(fileURLToPath(import.meta.url)), "..", "vendor", "studio");

/** 예전 통합 화면 진입점과 맞춘 자리. 사본을 쓰므로 하는 일이 없다. */
export function setStudioRoot() {}

/** 공용 부품 폴더 */
export const studioRoot = () => vendor;

/** 공용 UI 폴더 */
export const kitDir = () => join(vendor, "ui", "kit");

/** 화면 설정(화면 테마 읽기·쓰기, ~/.webd) */
export const studioSettings = async () => import(pathToFileURL(join(vendor, "scripts", "settings.mjs")).href);

/** 공용 부품 모듈(예: "tools/image/png.mjs") */
export const studioModule = async (rel) => import(pathToFileURL(join(vendor, ...rel.split("/"))).href);
