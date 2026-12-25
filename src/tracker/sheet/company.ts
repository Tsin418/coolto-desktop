/** Whether two ways of writing a company mean one employer. */
import { findCity } from "../../job-search/cities.js";
import { LEADING_CITY } from "../../jd/posting-vocabulary.js";

export interface CompanyKey {
  core: string;
  city: string;
  /** The city names a branch: "（深圳）" or "深圳分公司". */
  branch: boolean;
  /** The city stood in front of the name, where it may be part of it: "北京银行". */
  led?: boolean;
}

export function companyKey(name: string): CompanyKey {
  let text = name.normalize("NFKC").trim().toLowerCase();
  let city = "";
  let branch = false;
  const place = (value: string): boolean => {
    const found = findCity(value);
    if (!found) return false;
    city = found.zh;
    return branch = true;
  };
  text = text.replace(/[([【]([^()[\]【】]*)[)\]】]/gu, (whole, inside: string) =>
    place(inside) || /^(中国|china)$/u.test(inside.trim()) ? "" : whole);
  const office = /(\p{Script=Han}{2,4}?)分公司$/u.exec(text);
  if (office && place(office[1]!)) text = text.slice(0, office.index);
  const legal = /[\s,.]+(?:inc|ltd|limited|llc|corp|corporation|co|gmbh|plc)\.?\s*$/u;
  while (legal.test(text)) text = text.replace(legal, "");
  text = text.replace(/[\s,.·・]/gu, "").replace(/(?:股份|有限|责任)*公司$/u, "");
  const leading = LEADING_CITY.exec(text)?.[0] ?? "";
  if (leading && text.length - leading.length >= 2) {
    city ||= leading.replace(/市$/u, "");
    text = text.slice(leading.length);
    return { core: text, city, branch, led: true };
  }
  return { core: text, city, branch };
}

/** "branches" and "alike" are only worth pointing out: two cities of one company, or a longer name. */
export function compareCompanies(left: CompanyKey, right: CompanyKey): "same" | "branches" | "alike" | "different" {
  if (!left.core || !right.core) return "different";
  if (left.core === right.core) {
    if (!left.city !== !right.city && (left.led || right.led)) return "alike";
    if (!left.city || !right.city || left.city === right.city) return "same";
    return left.branch || right.branch ? "branches" : "different";
  }
  const [short, long] = left.core.length < right.core.length ? [left.core, right.core] : [right.core, left.core];
  return short.length >= 3 && long.startsWith(short) ? "alike" : "different";
}

/** A name without a city that fits two branches does not say which one is meant: only a hint then. */
export function repeats(mine: CompanyKey, others: readonly CompanyKey[]): "certain" | "maybe" | undefined {
  const found = new Set(others.map((other) => compareCompanies(mine, other)));
  if (found.has("same") && !found.has("branches")) return "certain";
  return found.has("same") || found.has("branches") || found.has("alike") ? "maybe" : undefined;
}
