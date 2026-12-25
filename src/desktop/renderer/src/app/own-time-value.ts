import { localeCode, translate } from "../i18n/locale";

/** The cities people say instead of a zone name; others are shown as the zone writes them. */
const CITIES: Record<string, string> = {
  "Asia/Shanghai": "北京时间", "Asia/Hong_Kong": "香港", "Asia/Taipei": "台北", "Asia/Singapore": "新加坡",
  "Asia/Tokyo": "东京", "Asia/Seoul": "首尔", "Europe/London": "伦敦", "Europe/Dublin": "都柏林",
  "Europe/Berlin": "柏林", "Europe/Paris": "巴黎", "Europe/Amsterdam": "阿姆斯特丹", "America/New_York": "纽约",
  "America/Chicago": "芝加哥", "America/Los_Angeles": "洛杉矶", "America/Toronto": "多伦多",
  "Australia/Sydney": "悉尼", "Asia/Dubai": "迪拜", "Asia/Kolkata": "印度", "Asia/Calcutta": "印度",
};

/** "3月16日周二 17:00" of `YYYY-MM-DDTHH:mm`, a clock that is shown as it is. */
export function clockOfDay(wall: string): string {
  const day = wall.length === 10;
  return new Date(`${day ? `${wall}T12:00` : wall}:00Z`).toLocaleString(localeCode(), {
    timeZone: "UTC", month: "short", day: "numeric", weekday: "short",
    ...day ? {} : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  });
}

/** `before → after|zone` or `one / other|zone` as the host writes it. */
export function ownTimeValue(value: string): string {
  const [times = "", zone = ""] = value.split("|");
  const city = CITIES[zone] ? translate(CITIES[zone]) : zone.split("/").at(-1)!.replace(/_/gu, " ");
  const text = times.split(" → ").map((side) => side.split(" / ").map(clockOfDay).join(translate(" 或 ")))
    .join(" → ");
  return `${text}${translate("（")}${city}${translate("）")}`;
}
