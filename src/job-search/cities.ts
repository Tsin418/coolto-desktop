/** Cities by both of their names, so that "深圳" finds a job in "Shenzhen, Guangdong, China". */
import { CITY_ROWS, OVERSEAS_ROWS } from "./city-table.js";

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

const PROVINCES = new Set(CITIES.map(({ province }) => province).filter(Boolean));
/** A place that does not say which city. */
const WIDE = /全国|不限|多地|多个城市|中国$|\bchina\b|anywhere|worldwide|global|remote|远程|telecommute|apac|asia/iu;

/** "上海、深圳" and "Shanghai, Shenzhen" are two places. */
export function placesIn(value: string): string[] {
  return [...new Set(value.split(/[、,，;；|/]+/u).map((part) => part.trim()).filter(Boolean))].slice(0, 5);
}

export function findCity(value: string): City | undefined {
  const name = value.trim().toLowerCase().replace(/市$/u, "").replace(/[\s'’-]/gu, "");
  return name ? CITIES.find(({ zh, en }) => zh === name || en.toLowerCase().replace(/[\s'’-]/gu, "") === name) : undefined;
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
    return city?.gb || (!city && /\p{Script=Han}/u.test(place)) ? "mainland" : "overseas";
  });
  return regions.includes("mainland") ? "mainland" : regions[0] ?? "any";
}

/** Whether a job is there: its city, only a wider place around it, or somewhere else. */
export function placeMatch(location: string, wanted: string): "city" | "wide" | "none" {
  const places = placesIn(wanted);
  if (!places.length) return "city";
  const text = location.trim();
  if (!text) return "wide";
  const matches = places.map((place) => onePlace(text, place));
  return matches.includes("city") ? "city" : matches.includes("wide") ? "wide" : "none";
}

function onePlace(location: string, place: string): "city" | "wide" | "none" {
  const city = findCity(place);
  if (!city) return location.toLowerCase().includes(place.toLowerCase()) ? "city" : "none";
  if (mentions(location, city)) return "city";
  if (CITIES.some((other) => other !== city && mentions(location, other))) return "none";
  const province = [...PROVINCES].find((name) => location.includes(name));
  if (province) return province === city.province ? "wide" : "none";
  return WIDE.test(location) ? "wide" : "none";
}

function mentions(location: string, { zh, en }: City): boolean {
  if (location.includes(zh)) return true;
  const at = location.toLowerCase().indexOf(en.toLowerCase());
  return at >= 0 && !/[a-z]/iu.test(location[at + en.length] ?? "") && !/[a-z]/iu.test(location[at - 1] ?? "");
}

/** The name an English site understands; an unknown place stays as typed. */
export function englishPlace(value: string): string {
  return findCity(value)?.en ?? value.trim();
}
