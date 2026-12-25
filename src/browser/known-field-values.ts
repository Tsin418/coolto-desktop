import { degreeChoices, highestStudy } from "./known-degrees.js";
import {
  applicantColumns, blockTitle, hintsAtSomebodyElse, historyKind, isAboutSomebodyElse, jobsFor, studiesFor,
} from "./known-field-blocks.js";
import { knownKeyOf, plainColumnName, type KnownKey } from "./known-field-names.js";
import {
  columnName, isAnswerChoice, isAnswerField, isEmptyField, plainText, writeOf, type Column, type KnownWrite,
} from "./known-field-writes.js";
import { isCountryOfNumber, phoneWrites } from "./known-phone.js";
import type { FormElementSummary } from "./types.js";
import { isUserOnlyFieldText } from "./user-only-field-policy.js";

export interface KnownEducation { school?: string; major?: string; degree?: string; start?: string; end?: string }
export interface KnownWork { company?: string; role?: string; start?: string; end?: string }

/** What the user's own material says. Both lists are newest first. */
export interface KnownFacts {
  name?: string | undefined; phone?: string | undefined; email?: string | undefined; city?: string | undefined;
  linkedin?: string | undefined; github?: string | undefined; website?: string | undefined;
  currentCompany?: string | undefined; currentTitle?: string | undefined; referralCode?: string | undefined;
  education: KnownEducation[];
  work: KnownWork[];
  /** Saved answers to common questions, under the exact question. */
  answers: Array<{ question: string; answer: string }>;
}

type Add = (field: FormElementSummary, value: string | undefined, choices?: string[]) => void;

export function planKnownWrites(fields: readonly FormElementSummary[], facts: KnownFacts): KnownWrite[] {
  const names = fields.map((field) => ({ section: field.section ?? "", name: columnName(field) }));
  const columns: Column[] = fields.flatMap((field, at) => {
    const { name } = names[at]!;
    // The placeholder names a field only where nothing else does: "Previous employer" holds a "Name" too.
    const next = names[at + 1];
    const own = isAnswerField(field) ? knownKeyOf(name) : undefined;
    const key = own ?? (isCountryOfNumber(field) && knownKeyOf(next?.name ?? "") === "phone" ? "dialCode" : undefined);
    const { section } = own ? names[at]! : next ?? names[at]!;
    return key && !isUserOnlyFieldText(name) && !hintsAtSomebodyElse(`${field.placeholder} ${field.hint ?? ""}`) ? [{ field, key, section, name: name.toLowerCase() }] : [];
  });
  const writes: KnownWrite[] = [];
  const add: Add = (field, value, choices = [value ?? ""]) => {
    const write = value?.trim() && isEmptyField(field) ? writeOf(field, value.trim(), choices) : undefined;
    if (write) writes.push(write);
  };
  const isHistory = (column: Column): boolean => !!historyKind(blockTitle(column));
  const addKnown = ({ key, name, field }: Column, value: string | undefined): void => {
    const degrees = key.toLowerCase().endsWith("degree") && value ? degreeChoices(value, name) : undefined;
    add(field, degrees ? degrees[0] : value, degrees);
  };
  historyWrites(columns.filter(isHistory), facts, addKnown);
  const rest = applicantColumns(columns.filter((column) => !isHistory(column)), names);
  writes.push(...phoneWrites(rest, facts.phone));
  for (const column of rest) {
    const { key, name, field } = column;
    // The same name twice outside a known block: nobody can tell whose or which one is meant.
    if (key === "phone" || key === "dialCode" || rest.filter((other) => other.name === name).length > 1) continue;
    // "名字" often means the whole name; beside a box for the family name it does not.
    if (name === "名字" && !rest.some((other) => other.key === "lastName")) continue;
    // How a Chinese name is spelt on an English form is not for this computer to guess.
    if (/^(?:first|last)Name$/u.test(key) && !/\p{Script=Han}/u.test(name) && /\p{Script=Han}/u.test(facts.name ?? "")) continue;
    // To confirm another address than the one that stands there would only be refused.
    if (key === "email" && rest.some((other) => other.key === key && !isEmptyField(other.field) && other.field.currentValue?.trim() !== facts.email)) continue;
    addKnown(column, plainValue(key, facts));
  }
  answerWrites(fields, facts, writes, add);
  return writes;
}

/** Education and work: the n-th block of the page gets the n-th entry it can be about, never a mix of two. */
function historyWrites(columns: readonly Column[], facts: KnownFacts, add: (column: Column, value: string | undefined) => void): void {
  type Entry = Record<string, string | undefined>;
  const kinds = [
    { kind: "education", keys: ["school", "major", "degree", "highestDegree", "start", "end"], marks: ["school", "major"] },
    { kind: "work", keys: ["company", "role", "start", "end"], marks: ["company", "role"] },
  ];
  for (const { kind, keys, marks } of kinds) {
    const inside = columns.filter(({ section, key }) => historyKind(section) === kind && keys.includes(key));
    const titles = [...new Set(inside.map(({ section }) => section))];
    const blocks = titles.map((title) => {
      const block = inside.filter(({ section }) => section === title);
      const found: { entries: readonly Entry[]; other?: true } = kind === "work" ? { entries: jobsFor(title, titles, facts.work) as Entry[] }
        : studiesFor(title, facts.education, block.some(({ key }) => key === "highestDegree")) as { entries: Entry[]; other?: true };
      // What the page holds already says which entry a block is about.
      const held = block.filter(({ key, field }) => marks.includes(key) && !isEmptyField(field));
      const said = held.length ? found.entries.filter((entry) => held.every(({ key, field }) => alike(entry[key], field.currentValue))) : undefined;
      return { block, ...found, said };
    });
    const taken = new Set(blocks.flatMap(({ said }) => said ?? []));
    for (const { block, entries, other, said } of blocks) {
      // Dates alone are asked for a permit or a stay as well.
      if (!other && !block.some(({ key }) => marks.includes(key))) continue;
      const entry = said ? said.length === 1 ? said[0] : undefined : other ? entries[0] : entries.find((one) => !taken.has(one));
      if (!entry) continue;
      if (!other) taken.add(entry);
      for (const column of block) {
        if (block.filter(({ name }) => name === column.name).length === 1) add(column, entry[column.key === "highestDegree" ? "degree" : column.key]);
      }
    }
  }
}

function plainValue(key: KnownKey, facts: KnownFacts): string | undefined {
  const name = facts.name?.trim() ?? "";
  const latin = /^[A-Za-z][A-Za-z .'-]*$/u.test(name);
  // Outside a block of the form, school, major and degree are those of the highest degree.
  const study = highestStudy(facts.education);
  switch (key) {
    case "name": return name;
    case "chineseName": return /^\p{Script=Han}/u.test(name) ? name : undefined;
    case "englishName": return latin ? name : undefined;
    case "firstName": return splitName(name)?.first;
    case "lastName": return splitName(name)?.last;
    case "email": case "city": case "linkedin": case "github": case "website":
    case "currentCompany": case "currentTitle": case "referralCode": return facts[key];
    case "school": return study?.school;
    case "major": return study?.major;
    case "degree": case "highestDegree": return study?.degree;
    // "Company" or "from" alone may mean many things.
    default: return undefined;
  }
}

const TWO_CHARACTER_SURNAMES = /^(?:欧阳|太史|端木|上官|司马|东方|独孤|南宫|万俟|闻人|夏侯|诸葛|尉迟|公羊|赫连|澹台|皇甫|宗政|濮阳|公冶|太叔|申屠|公孙|慕容|仲孙|钟离|长孙|宇文|司徒|鲜于|司空|令狐|轩辕)/u;

function splitName(name: string): { first: string; last: string } | undefined {
  if (/^\p{Script=Han}{2,4}$/u.test(name)) {
    const length = name.length > 2 && TWO_CHARACTER_SURNAMES.test(name) ? 2 : 1;
    return { last: name.slice(0, length), first: name.slice(length) };
  }
  const words = name.split(/\s+/u);
  return words.length === 2 && words.every((word) => /^[A-Za-z][A-Za-z'-]*$/u.test(word))
    ? { first: words[0]!, last: words[1]! } : undefined;
}

/** A saved answer goes where the page asks exactly the saved question. */
function answerWrites(
  fields: readonly FormElementSummary[], facts: KnownFacts, writes: KnownWrite[],
  add: (field: FormElementSummary, value: string) => void,
): void {
  for (const { question, answer } of facts.answers) {
    const asked = plainColumnName(question);
    if (!asked || isUserOnlyFieldText(asked)) continue;
    const boxes = fields.filter((field) => isAnswerField(field) && columnName(field) === asked &&
      !isAboutSomebodyElse(field.section));
    const [box] = boxes;
    if (boxes.length === 1 && box && !writes.some(({ fillId }) => fillId === box.fillId)) add(box, answer);
    const options = fields.filter((field) => isAnswerChoice(field) && plainColumnName(field.text ?? "") === asked);
    const chosen = options.filter((option) => plainColumnName(option.label) === answer.trim());
    if (chosen.length === 1 && !options.some((option) => option.checked)) {
      writes.push({ fillId: chosen[0]!.fillId, choices: [answer], how: "tick" });
    }
  }
}

function alike(known: string | undefined, held: string | undefined): boolean {
  const [a, b] = [plainText(known ?? ""), plainText(held ?? "")];
  return !!a && !!b && (a.includes(b) || b.includes(a));
}
