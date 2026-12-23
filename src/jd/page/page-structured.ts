/**
 * What a page says about its job for machines: a JSON-LD JobPosting. It is written by templates and
 * often left unfilled or copied, so the caller only believes what the visible page does not deny.
 */
import { decodeHtmlEntities } from "../../net/html-entities.js";
import { readHtmlPage } from "../../net/html-page.js";

export interface StructuredPosting {
  title?: string;
  company?: string;
  location?: string;
  pay?: string;
  description: string;
  expired: boolean;
}

type Json = Record<string, unknown>;
const MAX_DEPTH = 6;
const UNFILLED = /^(?:(?:job|position|your|the)? ?(?:title|company|city|country|region|state|location|address|description|name)(?: name| here)?|string|null|undefined|none|n\/?a|test|example|lorem ipsum.*|\{\{.*|\[.*\]|(?:职位|岗位|公司)?(?:名称|描述|地点|城市)|公司|请填写.*)$/iu;

export function structuredPostings(blocks: readonly string[], now = new Date()): StructuredPosting[] {
  return blocks.flatMap((block) => postingsIn(parsed(block), 0)).map((item) => posting(item, now));
}

/** Pages write line breaks, comments and trailing commas into JSON-LD; browsers never complain. */
function parsed(block: string): unknown {
  const text = block.replace(/^\s*(?:<!--|\/\*\s*<!\[CDATA\[\s*\*\/|\/\/\s*<!\[CDATA\[)|(?:-->|\/\*\s*\]\]>\s*\*\/|\/\/\s*\]\]>)\s*$/gu, "").trim();
  for (const attempt of [text, repaired(text), decodeHtmlEntities(text)]) {
    try { return JSON.parse(attempt); } catch { /* The next reading may be a valid one. */ }
  }
  return undefined;
}

/** The closing quote is optional, so that a string that never ends is passed over once, not once per quote. */
function repaired(text: string): string {
  return text.replace(/"(?:[^"\\]|\\[\s\S])*"?/gu, (string) => string.replace(/\r\n?|\n/gu, "\\n").replace(/[\u0000-\u001f]/gu, " "))
    .replace(/,\s*(?=[}\]])/gu, "");
}

function postingsIn(value: unknown, depth: number): Json[] {
  if (depth > MAX_DEPTH || !value || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap((item) => postingsIn(item, depth + 1));
  const item = value as Json;
  if ([item["@type"]].flat().some((type) => typeof type === "string" && /(?:^|\/)JobPosting$/u.test(type))) return [item];
  return ["@graph", "mainEntity", "mainEntityOfPage", "itemListElement", "item"].flatMap((key) => postingsIn(item[key], depth + 1));
}

function posting(item: Json, now: Date): StructuredPosting {
  const organization = [item.hiringOrganization].flat()[0];
  const title = stated(item.title ?? item.name);
  const company = stated(typeof organization === "string" ? organization : (organization as Json | undefined)?.name);
  const location = placesOf(item);
  const pay = payOf(item.baseSalary);
  const until = typeof item.validThrough === "string" ? Date.parse(item.validThrough) : Number.NaN;
  return {
    ...(title ? { title } : {}), ...(company ? { company } : {}), ...(location ? { location } : {}), ...(pay ? { pay } : {}),
    description: descriptionOf(item), expired: Number.isFinite(until) && until < now.getTime(),
  };
}

/** Some sites escape the HTML of the description once more, others leave it as plain text. */
function descriptionOf(item: Json): string {
  const parts = ["description", "responsibilities", "qualifications", "skills", "experienceRequirements"].flatMap((key) => {
    const value = item[key];
    if (typeof value !== "string" || !value.trim()) return [];
    const html = /<\/?[a-z]/iu.test(value) ? value : decodeHtmlEntities(value);
    const lines = /<\/?[a-z]/iu.test(html) ? readHtmlPage(html).text : html.replace(/\r\n?/gu, "\n").trim();
    return [{ key, lines }];
  });
  const [main] = parts;
  if (!main || main.key !== "description") return parts.map(({ key, lines }) => `## ${HEADING[key]}\n${lines}`).join("\n");
  const more = parts.slice(1).filter(({ lines }) => !main.lines.includes(lines.split("\n")[0]!));
  return [main.lines, ...more.map(({ key, lines }) => `## ${HEADING[key]}\n${lines}`)].join("\n");
}
const HEADING: Record<string, string> = {
  responsibilities: "Responsibilities", qualifications: "Qualifications", skills: "Skills", experienceRequirements: "Experience",
};

function placesOf(item: Json): string | undefined {
  const places = [item.jobLocation].flat().flatMap((place) => {
    if (typeof place === "string") return stated(place) ?? [];
    const { address, name } = (place ?? {}) as Json;
    return addressText([address].flat()[0]) ?? stated(name) ?? [];
  });
  if (/TELECOMMUTE/iu.test(String(item.jobLocationType ?? ""))) {
    const areas = [item.applicantLocationRequirements].flat().flatMap((area) => stated((area as Json | undefined)?.name) ?? []);
    places.unshift(["Remote", areas.join(", ")].filter(Boolean).join(", "));
  }
  return [...new Set(places)].slice(0, 10).join("; ") || undefined;
}

function addressText(address: unknown): string | undefined {
  if (typeof address === "string") return stated(address);
  const { addressLocality, addressRegion, addressCountry } = (address ?? {}) as Json;
  const country = stated(typeof addressCountry === "object" ? (addressCountry as Json | null)?.name : addressCountry);
  const [city, region] = [stated(addressLocality), stated(addressRegion)];
  if ([city, region].some((part) => part && /\p{Script=Han}/u.test(part))) {
    // "广东省 深圳市" is the city; "上海市 浦东新区" needs both.
    if (city && region && /区$|县$/u.test(city) && city !== region) return `${region}·${city}`;
    return city ?? region;
  }
  return [...new Set([city, region, city && region ? undefined : country])].filter(Boolean).join(", ") || undefined;
}

function payOf(value: unknown): string | undefined {
  const { currency, value: amount } = ([value].flat()[0] ?? {}) as Json;
  if (typeof amount !== "object" || amount === null) return undefined;
  const { minValue, maxValue, value: exact, unitText } = amount as Json;
  const figures = [...new Set([minValue ?? exact, maxValue].map(Number).filter((figure) => Number.isFinite(figure) && figure > 0))];
  if (!figures.length) return undefined;
  const unit = typeof unitText === "string" ? ` / ${unitText.toLowerCase()}` : "";
  return `${stated(currency) ?? ""} ${figures.map((figure) => figure.toLocaleString("en-US")).join(" - ")}${unit}`.trim();
}

/** A short name as written, or nothing when the template was never filled in. */
export function stated(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const text = decodeHtmlEntities(String(value)).replace(/<[^>]{0,200}>/gu, " ").replace(/\s+/gu, " ").trim();
  return text && text.length <= 200 && !UNFILLED.test(text) ? text : undefined;
}
