import { isRoleName } from "./posting-vocabulary.js";

const US_AND_CANADA = "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC AB BC MB NB NL NS ON PE QC SK".split(" ");
const CITY_AND_REST = /^(\p{Lu}[\p{L}.'’ -]{1,40}), (\p{Lu}[\p{L}.'’ -]{1,40}?)( \d{5})?(?:, (\p{Lu}[\p{L}. ]{1,30}))?$/u;
/** Large cities that postings name without a state or a country. */
const CITIES = new Set(("London|Manchester|Birmingham|Leeds|Bristol|Edinburgh|Glasgow|Cardiff|Belfast|Cork|Galway|Cambridge|Oxford|Dublin|Berlin|Munich|Hamburg|Frankfurt|Cologne|Amsterdam|Rotterdam|Utrecht|Eindhoven|Paris|Lyon|Toulouse|Barcelona|Madrid|Valencia|Lisbon|Porto|Milan|Rome|"
  + "Zurich|Geneva|Basel|Vienna|Prague|Warsaw|Krakow|Budapest|Bucharest|Stockholm|Copenhagen|Oslo|Helsinki|Brussels|Athens|Istanbul|Tel Aviv|Dubai|Abu Dhabi|New York|New York City|NYC|Boston|Chicago|Seattle|Denver|Atlanta|Miami|Dallas|Houston|Austin|"
  + "Philadelphia|San Francisco|San Jose|San Diego|Los Angeles|Palo Alto|Mountain View|Toronto|Vancouver|Montreal|Ottawa|Calgary|Sydney|Melbourne|Brisbane|Perth|Auckland|Tokyo|Osaka|Seoul|Taipei|Bangkok|Jakarta|Manila|Kuala Lumpur|Ho Chi Minh City|Hanoi|"
  + "Mumbai|Bangalore|Bengaluru|Hyderabad|Chennai|Pune|New Delhi|Shanghai|Beijing|Shenzhen|Guangzhou|Hangzhou|Mexico City|São Paulo|Buenos Aires|Cairo|Nairobi|Lagos|Cape Town|Johannesburg").split("|"));
let countries: Set<string> | undefined;

/** "London, UK", "Austin, TX 78701", "Singapore": a line, or a part of it, that is only a place. */
export function englishPlace(line: string): string | undefined {
  for (const part of line.split(/\s*[·•|｜;]\s*|\s{2,}|\s+[-–—/]\s+|\s*[（(]/u)) {
    const text = part.trim();
    if (isCountry(text) || CITIES.has(text) || /^remote(?! (?:type|work|status)$)(?:,? (?:in )?[\p{L}. ]{2,24})?$/iu.test(text)) return text;
    const [, city, region, , country] = CITY_AND_REST.exec(text) ?? [];
    // "Physician Assistant, PA" is a role with its licence, not a town in Pennsylvania.
    if (region && !isRoleName(city!) && (US_AND_CANADA.includes(region) || isCountry(region) || (country && isCountry(country)))) return text;
  }
  return undefined;
}

function isCountry(value: string): boolean {
  countries ??= readCountries();
  return countries.has(value.toLowerCase());
}

/** The names the system itself knows, so no list of countries has to be kept here. */
function readCountries(): Set<string> {
  const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  const found = new Set(["uk", "usa", "us", "u.s.", "uae", "hong kong", "macau"]);
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  for (const first of letters) for (const second of letters) {
    const name = names.of(first + second);
    if (name) found.add(name.toLowerCase());
  }
  return found;
}
