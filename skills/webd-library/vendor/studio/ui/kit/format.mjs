// 화면에 보이는 날짜·시간·개수 표기. 모든 도구가 같은 모양으로 보이도록 여기서만 만든다.
// 목록·기록: "12월 8일 14:30"(올해가 아니면 연도 앞에 붙임), 날짜만: "12월 8일", 툴팁: 연·요일·초까지.

const LOCALE = "ko-KR";
const FORMATS = {
  short: {month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23"},
  date: {month: "long", day: "numeric"},
  full: {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }
};

const toDate = value => {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * 날짜·시간을 화면 표기로 바꾼다. 읽을 수 없는 값이면 빈 문자열.
 * @param {Date|string|number|null|undefined} value ISO 문자열·밀리초·Date
 * @param {{style?: "short"|"date"|"full", now?: Date}} [options] style 기본 short. now는 올해 판정 기준(테스트용)
 * @returns {string}
 */
export function formatTime(value, {style = "short", now = new Date()} = {}) {
  const date = toDate(value);
  if (!date) return "";
  const options = {...(FORMATS[style] ?? FORMATS.short)};
  if (style !== "full" && date.getFullYear() !== now.getFullYear()) options.year = "numeric";
  return new Intl.DateTimeFormat(LOCALE, options).format(date);
}

/**
 * 시각을 보여 주는 <time> 요소. 툴팁(data-tip)에 연·요일·초까지 적는다.
 * @param {Date|string|number} value
 * @param {{style?: "short"|"date", className?: string}} [options]
 * @returns {HTMLTimeElement}
 */
export function timeElement(value, {style = "short", className = ""} = {}) {
  const node = document.createElement("time");
  const date = toDate(value);
  if (className) node.className = className;
  node.textContent = formatTime(date, {style});
  if (date) {
    node.dateTime = date.toISOString();
    node.dataset.tip = formatTime(date, {style: "full"});
  }
  return node;
}

/**
 * 개수·픽셀 수 같은 정수를 세 자리마다 쉼표를 넣어 보인다(브라우저 언어와 상관없이 한국어 표기).
 * @param {number} value
 * @returns {string}
 */
export const formatCount = value => Number(value).toLocaleString(LOCALE);
