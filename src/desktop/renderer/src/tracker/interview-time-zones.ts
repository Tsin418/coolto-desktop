import type { DialogSelectOption } from "../components/dialog-select-types.js";
import { localeCode, translate, translateFormat } from "../i18n/locale.js";

/** Where employers of an online interview usually sit; any other stored zone is listed as well. */
const CITIES: Readonly<Record<string, string>> = {
  "Asia/Shanghai": "北京", "Asia/Hong_Kong": "香港", "Asia/Singapore": "新加坡", "Asia/Tokyo": "东京",
  "Australia/Sydney": "悉尼", "Europe/London": "伦敦", "Europe/Berlin": "柏林",
  "America/New_York": "纽约", "America/Chicago": "芝加哥", "America/Los_Angeles": "洛杉矶",
};

/** The offset is the one of the interview's day: many zones move their clocks twice a year. */
export function timeZoneLabel(zone: string, at: string | null): string {
  const city = CITIES[zone];
  const offset = new Intl.DateTimeFormat(localeCode(), { timeZone: zone, timeZoneName: "shortOffset" })
    .formatToParts(at ? new Date(at) : new Date()).find((part) => part.type === "timeZoneName")?.value;
  return translateFormat("{city}（{offset}）", { city: city ? translate(city) : zone, offset: offset ?? zone });
}

export function timeZoneOptions(zones: readonly string[], at: string | null): DialogSelectOption[] {
  return [...new Set([...zones, ...Object.keys(CITIES)])]
    .map((value) => ({ value, label: timeZoneLabel(value, at) }));
}
