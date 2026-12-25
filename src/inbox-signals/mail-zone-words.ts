import { isNamedTimeZone, resolveInstant } from "../tracker/zoned-instant.js";

/** A time zone as a mail names it: GMT+8, BST, 北京时间, London time, Europe/London. */
export interface MailZoneWords { index: number; end: number; words: string; meaning: ZoneMeaning }
/** Fixed offsets in minutes, and zones whose own clock counts: people write EST in summer too. */
export interface ZoneMeaning { offsets: readonly number[]; zones: readonly string[] }

const zone = (name: string, ...offsets: number[]): ZoneMeaning => ({ zones: [name], offsets });
const NEW_YORK = "America/New_York";
const LOS_ANGELES = "America/Los_Angeles";
const SHANGHAI = zone("Asia/Shanghai");
const UTC = zone("UTC");
const ABBREVIATIONS: Record<string, ZoneMeaning> = {
  // "3pm GMT" is written in the British summer too, and "BST" out of it.
  GMT: zone("Europe/London", 0), BST: zone("Europe/London", 60), UTC, WET: zone("Europe/Lisbon"), CET: zone("Europe/Berlin", 60), CEST: zone("Europe/Berlin", 120),
  EET: zone("Europe/Helsinki", 120), EEST: zone("Europe/Helsinki", 180),
  EST: zone(NEW_YORK, -300), EDT: zone(NEW_YORK, -240), ET: zone(NEW_YORK),
  CST: zone("America/Chicago", -360, 480), CDT: zone("America/Chicago", -300), CT: zone("America/Chicago"),
  MST: zone("America/Denver", -420), MDT: zone("America/Denver", -360), MT: zone("America/Denver"),
  PST: zone(LOS_ANGELES, -480), PDT: zone(LOS_ANGELES, -420), PT: zone(LOS_ANGELES),
  IST: { zones: [], offsets: [330, 60, 120] }, HKT: zone("Asia/Hong_Kong"), SGT: zone("Asia/Singapore"),
  JST: zone("Asia/Tokyo"), KST: zone("Asia/Seoul"), MSK: zone("Europe/Moscow"), SAST: zone("Africa/Johannesburg"),
  AWST: zone("Australia/Perth"), ACST: zone("Australia/Adelaide", 570), ACDT: zone("Australia/Adelaide", 630),
  AEST: zone("Australia/Sydney", 600), AEDT: zone("Australia/Sydney", 660), NZST: zone("Pacific/Auckland", 720), NZDT: zone("Pacific/Auckland", 780),
};
const PLACES: readonly [string, ZoneMeaning][] = [
  ["北京|中国标准|beijing|shanghai|china standard|china", SHANGHAI], ["香港|hong kong", zone("Asia/Hong_Kong")],
  ["台北|台湾|taipei", zone("Asia/Taipei")], ["新加坡|singapore", zone("Asia/Singapore")],
  ["东京|日本|tokyo|japan", zone("Asia/Tokyo")], ["首尔|韩国|seoul|korea", zone("Asia/Seoul")],
  ["伦敦|英国|london|uk|british", zone("Europe/London")], ["柏林|德国|berlin|german|central european", zone("Europe/Berlin")],
  ["巴黎|法国|paris|french", zone("Europe/Paris")], ["dublin|irish", zone("Europe/Dublin")], ["amsterdam|dutch", zone("Europe/Amsterdam")],
  ["美东|美国东部|纽约|eastern(?: standard| daylight)?|new york", zone(NEW_YORK)],
  ["美西|美国西部|太平洋|洛杉矶|旧金山|pacific(?: standard| daylight)?|los angeles|san francisco|seattle", zone(LOS_ANGELES)],
  ["美中|美国中部|central(?: standard| daylight)?|chicago", zone("America/Chicago")], ["mountain(?: standard| daylight)?|denver", zone("America/Denver")],
  ["toronto", zone("America/Toronto")], ["悉尼|sydney|melbourne", zone("Australia/Sydney")], ["dubai|迪拜", zone("Asia/Dubai")],
  ["india(?:n standard)?|印度", zone("Asia/Kolkata")],
];
/** "10:00 GMT - 11:00", "GMT - 6 January" and a list below "GMT" are no offsets. */
const NO_OFFSET = "(?![-–] +(?:\\d{1,2}(?:[:.]\\d|\\s*(?:[ap]\\.?m|st|nd|rd|th|jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec|[月日/.]))))";
const OFFSET = new RegExp(`\\b(?:GMT|UTC)[^\\S\\n]*${NO_OFFSET}([+-])[^\\S\\n]*(\\d{1,2})(?::?(\\d{2}))?(?!\\d)|` +
  /(?<=:\d{2}\s?)(\+)(\d{2}):?(\d{2})(?![\d:])/u.source, "giu");
const ABBREVIATION = new RegExp(`(?<![A-Za-z+/])(?:${Object.keys(ABBREVIATIONS).join("|")})(?![A-Za-z0-9+/-]|[^\\S\\n]*${NO_OFFSET}[+-][^\\S\\n]*\\d|\\s+\\d{5}(?!\\d))`, "gu");
const PLACE = new RegExp(PLACES.map(([names]) => `((?<![a-z])(?:${names}))`).join("|"), "giu");
const PLACE_TAIL = /^\s*(?:标准)?(?:时间|時間|time\b)/iu;
/** Offsets that stand for one place all year; others are only an offset. */
const OFFSET_ZONES: Record<number, ZoneMeaning> = { 0: UTC, 330: zone("Asia/Kolkata"), 480: SHANGHAI, 540: zone("Asia/Tokyo") };
const IANA = /\b(?:Africa|America|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/[A-Za-z_]+(?:\/[A-Za-z_]+)?/gu;

export function readZoneWords(text: string): MailZoneWords[] {
  const found: MailZoneWords[] = [];
  const add = (index: number, words: string, meaning: ZoneMeaning): void => {
    const end = index + words.length;
    if (!found.some((item) => index < item.end && end > item.index)) found.push({ index, end, words, meaning });
  };
  for (const match of text.matchAll(OFFSET)) {
    const minutes = Number(match[2] ?? match[5]) * 60 + Number(match[3] ?? match[6] ?? 0);
    const offset = (match[1] ?? match[4]) === "-" ? -minutes : minutes;
    if (minutes <= 14 * 60) add(match.index, match[0], OFFSET_ZONES[offset] ?? { zones: [], offsets: [offset] });
  }
  for (const match of text.matchAll(IANA)) if (isNamedTimeZone(match[0])) add(match.index, match[0], zone(match[0]));
  for (const match of text.matchAll(PLACE)) {
    const tail = PLACE_TAIL.exec(text.slice(match.index + match[0].length, match.index + match[0].length + 12))?.[0];
    const place = PLACES[match.slice(1).findIndex((item) => item !== undefined)];
    // "09:00 (London)": in brackets behind a time the place alone is enough.
    const inBrackets = /[\dm]\s?\(\s*$/iu.test(text.slice(Math.max(0, match.index - 6), match.index)) &&
      /^\s*\)/u.test(text.slice(match.index + match[0].length));
    if (place && (tail || inBrackets)) add(match.index, `${match[0]}${tail ?? ""}`, place[1]);
  }
  for (const match of text.matchAll(ABBREVIATION)) {
    if (!isWordOfSentence(text, match.index, match[0])) add(match.index, match[0], ABBREVIATIONS[match[0]]!);
  }
  return found.sort((left, right) => left.index - right.index);
}

/** "2027届MT项目": two capitals inside Chinese words, with no clock before them, name something else. */
function isWordOfSentence(text: string, index: number, word: string): boolean {
  const after = text.slice(index + word.length, index + word.length + 8).trimStart();
  return word.length === 2 && /^\p{Script=Han}/u.test(after) && !/^(?:时间|時間)/u.test(after) &&
    !/(?:[\d点點时時分]|\d\s?[ap]\.?m\.?)\s*$/iu.test(text.slice(Math.max(0, index - 8), index));
}

/** The instants a wall time can be when the mail names this zone. */
export function instantsIn(wall: string, meaning: ZoneMeaning): number[] {
  const utc = resolveInstant(wall, "UTC");
  return [...new Set([
    ...meaning.offsets.map((minutes) => utc - minutes * 60_000),
    ...meaning.zones.map((name) => resolveInstant(wall, name)),
  ])].filter(Number.isFinite);
}
