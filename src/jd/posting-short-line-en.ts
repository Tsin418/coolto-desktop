/** "Data Engineer at Larkfield, London, £70k", "Northwind is hiring a Data Engineer in Singapore". */
import { isEnglishEmployer } from "./employer-words.js";
import { englishPlace } from "./posting-place-en.js";
import { isRoleName, withoutFacts } from "./posting-vocabulary.js";

const NAME = "\\p{Lu}[\\p{L}\\p{N}&.'’-]*(?: (?:\\p{Lu}[\\p{L}\\p{N}&.'’-]*|&|of|and)){0,3}";
const OPENING = /^(?:(?:hi|hello|hey|dear)\b[^,!:]{0,24}[,!:]\s*|(?:we(?:'|’)?re |we are |now )?hiring\s*[!:–—-]+\s*|(?:opportunity|role|job|position|opening)\s*[:–—-]\s*)+/iu;
const HIRING = new RegExp(`^(${NAME}) (?:is |are )?(?:now |currently )?(?:hiring|looking for|seeking) (?:an? )?(\\p{Lu}[^.!|,]{2,60}?)(?: in ((?:St\\. )?\\p{Lu}[\\p{L}' -]{1,30}?(?:, \\p{Lu}[\\p{L} ]{1,20}?)?))?(?=\\s*(?:[.!|,(]|\\s[-–—]\\s|$))`, "u");
const AT = new RegExp(`^(\\p{Lu}[^.!?|,]{2,80}?)(?: at |\\s*@\\s*)(${NAME})(?=\\s*(?:[.!|,·•(]|\\s[-–—]\\s|$))`, "u");
const SOMEBODY = /^(?:they|we|he|she|it|this|that|who|anyone|somebody|someone|(?:our|my|the|a|one) .*|client|clients?)$/iu;
const BREAK = /\s*[|｜·•]\s*|\s+[-–—]\s+/u;

export interface EnglishLine { role: string; employer?: string; place?: string }

export function readEnglishLine(line: string, link?: string): EnglishLine | undefined {
  const text = line.replace(OPENING, "").trim();
  const found = readSentence(text, link);
  if (found) return found;
  // "I'm a recruiter. They are hiring a Data Scientist in Dublin." names one job in one of its sentences.
  const said = text.split(/(?<=[.!?])\s+/u);
  const jobs = said.length > 1 ? said.flatMap((sentence) => readSentence(sentence, link) ?? []) : [];
  return jobs.length === 1 ? jobs[0] : undefined;
}

function readSentence(text: string, link: string | undefined): EnglishLine | undefined {
  const hiring = HIRING.exec(text);
  const at = hiring ? undefined : AT.exec(text);
  const said = hiring ?? at;
  const parts = text.slice(said?.[0].length ?? 0).split(BREAK).map((part) => part.trim()).filter(Boolean);
  const found = said ? { role: (hiring ? hiring[2] : at![1])!, employer: (hiring ? hiring[1] : at![2])! } : roleIn(parts);
  if (!found || !isRoleName(found.role)) return undefined;
  // "Product Manager (London or remote)" keeps its place in brackets, "Backend Engineer (Go)" its craft.
  const [, bare = "", inside = ""] = /^(.*\S)\s*\(([^()]{2,40})\)$/u.exec(found.role) ?? [];
  const boxed = inside.split(/\s+or\s+|\s*[/,]\s*/iu).map(placeOf).find(Boolean);
  const rest = parts.filter((part) => part !== found.role);
  const employer = found.employer && !SOMEBODY.test(found.employer) ? found.employer : said ? undefined : only(rest.filter((part) => !placeOf(part) && isEnglishEmployer(part, link)));
  const place = hiring?.[3]?.trim() ?? boxed ?? rest.map(placeOf).find(Boolean);
  return { role: boxed && isRoleName(bare) ? bare : found.role, ...(employer ? { employer } : {}), ...(place ? { place } : {}) };
}

function roleIn(parts: readonly string[]): { role: string; employer?: string } | undefined {
  const roles = parts.map((part) => withoutFacts(part)).filter(isRoleName);
  if (roles.length !== 1) return undefined;
  // "Senior Designer, Remote, $100k" goes on with facts; "Director, Engineering" does not.
  const [first = "", ...rest] = roles[0]!.split(/,\s+/u);
  return { role: rest.length && isRoleName(first) && rest.every((part) => placeOf(part)) ? first : roles[0]! };
}

/** "Remote (EU)", "London, UK", "Manchester (hybrid)". */
function placeOf(part: string): string | undefined {
  if (/^remote\b.{0,24}$/iu.test(part)) return part;
  const pieces = part.split(/,\s+/u).map((piece) => piece.trim()).filter(Boolean);
  return englishPlace(part) ?? pieces.map((piece, at) => englishPlace(`${piece}, ${pieces[at + 1] ?? ""}`) ?? englishPlace(piece)).find(Boolean);
}

function only(names: readonly string[]): string | undefined {
  return new Set(names).size === 1 ? names[0] : undefined;
}
