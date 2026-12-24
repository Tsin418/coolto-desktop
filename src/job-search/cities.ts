/** Cities by both of their names, so that "深圳" finds a job in "Shenzhen, Guangdong, China". */
import { CITY_ROWS, OVERSEAS_ROWS, PROVINCE_ROWS } from "./city-table.js";

export interface City {
  zh: string;
  en: string;
  /** Empty outside China. */
  province: string;
  /** Administrative code (GB/T 2260); empty when there is none. */
  gb: string;
  boss: number;
  zhaopin: number;
  job51: string;
}

export const CITIES: readonly City[] = [
  ...CITY_ROWS.map(([zh, en, province, gb, boss, zhaopin, job51]) => ({ zh, en, province, gb, boss, zhaopin, job51 })),
  ...OVERSEAS_ROWS.map(([zh, en]) => ({ zh, en, province: "", gb: "", boss: 0, zhaopin: 0, job51: "" })),
];

const HAN = /\p{Script=Han}/u;
/** A place that does not say which city, and one that only says China. */
const WIDE = /全国|不限|多地|多个城市|anywhere|worldwide|global|remote|远程|telecommute|apac|asia/iu;
const CHINA = /中国|\bchina\b/iu;
/** Typed as the city it means the same as leaving it out. */
const ANY_CITY = /^(?:全国|不限|任意|中国|内地|china|anywhere|any)$/iu;

/** Short names for several places at once. */
const GROUPS: Record<string, string> = { "北上广深": "北京、上海、广州、深圳", "北上广": "北京、上海、广州", "北上深": "北京、上海、深圳", "江浙沪": "上海、江苏、浙江" };
/** "上海或远程": work from anywhere is wished beside the places, it is not a place. */
const REMOTE_WORD = /^(?:远程(?:办公|工作)?|remote|在家办公)$/iu;

/** "上海、深圳", "上海或远程" and "Shanghai or Shenzhen" name several wishes. */
function wishes(value: string): string[] {
  return value.replace(/北上广深|北上广|北上深|江浙沪/gu, (name) => GROUPS[name]!)
    .split(/[、,，;；|/]+|\s+(?:or|and|&)\s+|(?<=\p{Script=Han}{2})[或和及]|\s*或者?\s*(?=远程)|(?<=\p{Script=Han})\s+(?=\p{Script=Han})/iu)
    .map((part) => part.trim()).filter(Boolean);
}

export function placesIn(value: string): string[] {
  return [...new Set(wishes(value).filter((part) => !ANY_CITY.test(part) && !REMOTE_WORD.test(part)))].slice(0, 5);
}

export function wantsRemote(value: string): boolean {
  return wishes(value).some((part) => REMOTE_WORD.test(part));
}

export function findCity(value: string): City | undefined {
  const name = value.trim().toLowerCase().replace(/市$/u, "").replace(/[\s'’-]/gu, "");
  if (!name) return undefined;
  const exact = CITIES.find(({ zh, en }) => zh === name || en.toLowerCase().replace(/[\s'’-]/gu, "") === name);
  if (exact || !HAN.test(name)) return exact;
  // "广东省深圳市南山区"
  const province = PROVINCE_ROWS.find(([zh]) => name.startsWith(zh))?.[0] ?? "";
  const rest = name.slice(province.length).replace(/^省/u, "");
  return CITIES.find(({ zh }) => name.startsWith(zh) || rest.startsWith(zh));
}

/** "广东", "广东省" and "Guangdong"; a city that is its own province counts as the city. */
export function findProvince(value: string): { zh: string; gb: string } | undefined {
  const name = value.trim().toLowerCase().replace(/(?:省|自治区)$/u, "");
  const [zh, , gb = ""] = PROVINCE_ROWS.find(([known, en]) => known === name || en.toLowerCase() === name) ?? [];
  return zh && !findCity(zh) ? { zh, gb } : undefined;
}

/** The one city of a query; undefined for none, several or an unknown one. */
export function onlyCity(value: string): City | undefined {
  const places = placesIn(value);
  return places.length === 1 ? findCity(places[0]!) : undefined;
}

export type Region = "mainland" | "hongkong" | "overseas" | "any";

export function regionOf(value: string): Region {
  const regions = placesIn(value).map((place): Region => {
    const city = findCity(place);
    if (city?.zh === "香港") return "hongkong";
    // Sites of the mainland list jobs in Macau too.
    if (city?.zh === "澳门") return "mainland";
    return city?.gb || (!city && (HAN.test(place) || findProvince(place))) ? "mainland" : "overseas";
  });
  return regions.includes("mainland") ? "mainland" : regions[0] ?? "any";
}

/** Whether a job is there: its city, only a wider place around it, or somewhere else. */
export function placeMatch(location: string, wanted: string): "city" | "wide" | "none" {
  const places = placesIn(wanted);
  // With nothing but "远程" as the city, a job has to say that it is remote.
  if (!places.length) return !wantsRemote(wanted) || /远程|\bremote\b|telecommute/iu.test(location) ? "city" : "none";
  const text = location.trim();
  if (!text) return "wide";
  const matches = places.map((place) => onePlace(text, place));
  return matches.includes("city") ? "city" : matches.includes("wide") ? "wide" : "none";
}

function onePlace(location: string, place: string): "city" | "wide" | "none" {
  const city = findCity(place);
  const wanted = city ? undefined : findProvince(place)?.zh;
  const stated = PROVINCE_ROWS.find(([zh, en]) => location.includes(zh) || hasWord(location, en))?.[0];
  if (wanted && (stated === wanted || CITIES.some((other) => other.province === wanted && mentions(location, other)))) return "city";
  if (!city && !wanted) return location.toLowerCase().includes(place.toLowerCase()) ? "city" : "none";
  if (city && mentions(location, city)) return "city";
  if (CITIES.some((other) => other !== city && mentions(location, other))) return "none";
  if (stated) return stated === city?.province ? "wide" : "none";
  if (CHINA.test(location)) return wanted || city?.province ? "wide" : "none";
  return WIDE.test(location) ? "wide" : "none";
}

function mentions(location: string, { zh, en }: City): boolean {
  return location.includes(zh) || hasWord(location, en);
}

function hasWord(text: string, word: string): boolean {
  const at = text.toLowerCase().indexOf(word.toLowerCase());
  return at >= 0 && !/[a-z]/iu.test(text[at + word.length] ?? "") && !/[a-z]/iu.test(text[at - 1] ?? "");
}

/** The name an English site understands; an unknown place stays as typed. */
export function englishPlace(value: string): string {
  return findCity(value)?.en ?? value.trim();
}
