import {
  EDUCATION_BLOCK, knownKeyOf, OTHERS_BLOCK, plainColumnName, PROJECT_BLOCK, WORK_BLOCK, type KnownKey,
} from "./known-field-names.js";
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

/** One thing to write. `choices`: tried in order, each has to be offered word for word. */
export interface KnownWrite { fillId: string; choices: string[]; how: "text" | "list" | "tick" }

const NOTHING_CHOSEN = /^(?:请选择.*|(?:please )?(?:select|choose)\b.*|[-–—\s]*|--.*--)$/iu;
const DIAL_ONLY = /^(?:(?:china|中国(?:大陆)?)\s*)?[(（]?\+\d{1,4}[)）]?$/iu;
const PLAIN_TYPES = ["submit", "button", "reset", "image", "password", "hidden", "file", "checkbox", "radio"];

export function isAnswerChoice(field: FormElementSummary): boolean { return field.checked !== undefined; }

/** A field that is answered by a text or an entry of a list. */
export function isAnswerField(field: FormElementSummary): boolean {
  if (isAnswerChoice(field) || PLAIN_TYPES.includes(field.inputType ?? "")) return false;
  if (["input", "textarea", "select", "contenteditable"].includes(field.elementType) || field.role === "combobox") return true;
  // A list the page draws itself: its box shows that nothing is chosen.
  return ["button", "other"].includes(field.elementType) &&
    (NOTHING_CHOSEN.test(field.text?.trim() || "x") || knownKeyOf(field.label) === "dialCode" ||
      DIAL_ONLY.test(field.currentValue?.trim() || field.text?.trim() || ""));
}

export function isEmptyField(field: FormElementSummary): boolean {
  const held = field.currentValue?.trim() ?? "";
  return !held || held === field.placeholder.trim() || NOTHING_CHOSEN.test(held);
}

export function columnName(field: FormElementSummary): string {
  return plainColumnName(field.label || field.placeholder);
}

interface Column { field: FormElementSummary; key: KnownKey; section: string }

export function planKnownWrites(fields: readonly FormElementSummary[], facts: KnownFacts): KnownWrite[] {
  const columns: Column[] = fields.flatMap((field) => {
    const section = field.section ?? "";
    const key = isAnswerField(field) ? knownKeyOf(field.label) ?? knownKeyOf(field.placeholder) : undefined;
    return key && !OTHERS_BLOCK.test(section) && !isUserOnlyFieldText(columnName(field)) ? [{ field, key, section }] : [];
  });
  const writes: KnownWrite[] = [];
  const add = (field: FormElementSummary, value: string | undefined, choices = [value ?? ""]): void => {
    const write = value?.trim() && isEmptyField(field) ? writeOf(field, value.trim(), choices) : undefined;
    if (write) writes.push(write);
  };
  const blocks = blockWrites(columns, facts, add);
  const rest = columns.filter((column) => !blocks.has(column));
  phoneWrites(rest, facts, writes);
  for (const column of rest) {
    // The same name twice outside a known block: nobody can tell whose or which one is meant.
    const name = columnName(column.field).toLowerCase();
    if (column.key === "phone" || column.key === "dialCode" ||
      rest.filter((other) => columnName(other.field).toLowerCase() === name).length > 1) continue;
    // "名字" often means the whole name; beside a box for the family name it does not.
    if (name === "名字" && !rest.some(({ key }) => key === "lastName")) continue;
    // How a Chinese name is spelt on an English form is not for this computer to guess.
    if (/^(?:first|last)Name$/u.test(column.key) && !/\p{Script=Han}/u.test(columnName(column.field)) &&
      /\p{Script=Han}/u.test(facts.name ?? "")) continue;
    add(column.field, plainValue(column.key, facts), column.key.toLowerCase().endsWith("degree")
      ? degreeChoices(plainValue(column.key, facts)) : undefined);
  }
  answerWrites(fields, facts, writes, add);
  return writes;
}

/** Education and work: the n-th block of the page gets the n-th entry, never a mix of two. */
function blockWrites(
  columns: readonly Column[], facts: KnownFacts,
  add: (field: FormElementSummary, value: string | undefined, choices?: string[]) => void,
): Set<Column> {
  const done = new Set<Column>();
  const kinds = [
    { is: EDUCATION_BLOCK, entries: facts.education as Array<Record<string, string | undefined>>, keys: ["school", "major", "degree", "highestDegree", "start", "end"], marks: ["school", "major"] },
    { is: WORK_BLOCK, entries: facts.work as Array<Record<string, string | undefined>>, keys: ["company", "role", "start", "end"], marks: ["company", "role"] },
  ];
  for (const { is, entries, keys, marks } of kinds) {
    const inside = columns.filter(({ section, key }) => is.test(section) && !PROJECT_BLOCK.test(section) && keys.includes(key));
    const sections = [...new Set(inside.map(({ section }) => section))];
    // What the page holds already says which entry a block is about.
    const held = sections.map((section) => inside.filter((column) => column.section === section &&
      marks.includes(column.key) && !isEmptyField(column.field)));
    const matches = held.map((marked) => !marked.length ? undefined : entries.findIndex((entry) =>
      marked.every(({ key, field }) => alike(entry[key], field.currentValue))));
    const free = entries.map((_, at) => at).filter((at) => !matches.includes(at));
    // Blocks without a mark of their own take the other entries, in the order of the page.
    let taken = 0;
    sections.forEach((section, order) => {
      const block = inside.filter((column) => column.section === section);
      for (const column of block) done.add(column);
      const at = matches[order] ?? free[taken++];
      const entry = at === undefined ? undefined : entries[at];
      if (!entry) return;
      for (const { key, field } of block) {
        if (block.filter((other) => other.key === key).length > 1) continue;
        const value = entry[key === "highestDegree" ? "degree" : key];
        add(field, value, key.toLowerCase().endsWith("degree") ? degreeChoices(value) : undefined);
      }
    });
  }
  return done;
}

function plainValue(key: KnownKey, facts: KnownFacts): string | undefined {
  const name = facts.name?.trim() ?? "";
  const latin = /^[A-Za-z][A-Za-z .'-]*$/u.test(name);
  // Outside a block of the form, school, major and degree are those of the highest degree.
  const study = [...facts.education].sort((a, b) => degreeRank(b.degree) - degreeRank(a.degree))[0];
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

/** The number and, where the page asks for it in a box of its own, the country code. */
function phoneWrites(columns: readonly Column[], facts: KnownFacts, writes: KnownWrite[]): void {
  const phone = facts.phone?.trim();
  if (!phone) return;
  const asked = columns.filter(({ key }) => key === "phone" || key === "dialCode");
  // Of several phone boxes, one that shows only a code is the box of the code.
  const isCode = ({ key, field }: Column): boolean => key === "dialCode" || DIAL_ONLY.test(field.currentValue?.trim() ?? "") &&
    (asked.length > 1 || field.elementType !== "input" || field.role === "combobox");
  const codes = asked.filter(isCode);
  const numbers = asked.filter((column) => !isCode(column));
  if (numbers.length !== 1 || codes.length > 1) return;
  const bare = phone.replace(/[\s()（）-]/gu, "");
  const national = /^(?:\+86)?(1[3-9]\d{9})$/u.exec(bare)?.[1];
  const [code, number] = [codes[0]?.field, numbers[0]!.field];
  const held = number.currentValue?.trim() ?? "";
  // A code the site put there alone leaves the box as good as empty.
  const isOpen = isEmptyField(number) || DIAL_ONLY.test(held);
  let value = phone;
  if (code && national) {
    const shown = isEmptyField(code) ? "" : code.currentValue!.trim();
    if (!shown) {
      const write = writeOf(code, "+86", ["+86", "China +86", "China", "中国 +86", "中国大陆 +86", "中国"]);
      if (write) writes.push(write);
      // Without its code in the box the number says it itself.
      value = write ? national : `+86 ${national}`;
    } else value = /\+86\b/u.test(shown) ? national : `+86 ${national}`;
  } else if (national && DIAL_ONLY.test(held)) value = `+86 ${national}`;
  const write = isOpen ? writeOf(number, value, [value]) : undefined;
  if (write) writes.push(write);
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
      !OTHERS_BLOCK.test(field.section ?? ""));
    const [box] = boxes;
    if (boxes.length === 1 && box && !writes.some(({ fillId }) => fillId === box.fillId)) add(box, answer);
    const options = fields.filter((field) => isAnswerChoice(field) && plainColumnName(field.text ?? "") === asked);
    const chosen = options.filter((option) => plainColumnName(option.label) === answer.trim());
    if (chosen.length === 1 && !options.some((option) => option.checked)) {
      writes.push({ fillId: chosen[0]!.fillId, choices: [answer], how: "tick" });
    }
  }
}

function writeOf(field: FormElementSummary, value: string, choices: string[]): KnownWrite | undefined {
  const { fillId, inputType, options } = field;
  if (value === "present") return undefined;
  if (inputType === "date" && !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return undefined;
  if (inputType === "month") return /^\d{4}-\d{2}/u.test(value) ? { fillId, choices: [value.slice(0, 7)], how: "text" } : undefined;
  if (field.elementType === "select" && options?.length) {
    const offered = choices.map((choice) => options.find((option) => sameText(option, choice) ||
      sameText(option.replace(/\s*[(（]?\+\d{1,4}[)）]?$/u, ""), choice))).find(Boolean);
    return offered ? { fillId, choices: [offered], how: "list" } : undefined;
  }
  const list = field.elementType === "select" || field.role === "combobox" || field.readOnly === true ||
    ["button", "other"].includes(field.elementType);
  return { fillId, choices: list ? choices : [value], how: list ? "list" : "text" };
}

const DEGREES: ReadonlyArray<readonly string[]> = [
  ["大专", "专科", "大学专科", "Associate", "Associate's", "Associate's Degree", "Associate Degree"],
  ["本科", "大学本科", "Bachelor", "Bachelor's", "Bachelor's Degree", "Bachelor Degree"],
  ["硕士", "硕士研究生", "Master", "Master's", "Master's Degree", "Master Degree"],
  ["博士", "博士研究生", "Doctorate", "PhD", "Ph.D.", "Doctoral Degree"],
];

/** The same degree in other words; another degree is never offered in its place. */
function degreeChoices(value: string | undefined): string[] {
  const own = value?.trim() ?? "";
  return [own, ...(DEGREES.find((words) => words.some((word) => sameText(word, own))) ?? []).filter((word) => word !== own)];
}

function degreeRank(degree: string | undefined): number {
  return DEGREES.findIndex((words) => words.some((word) => (degree ?? "").includes(word)));
}

const sameText = (a: string, b: string): boolean => plainText(a) === plainText(b);
const plainText = (text: string): string => text.normalize("NFKC").replace(/[’‘]/gu, "'").replace(/\s+/gu, " ").trim().toLowerCase();

function alike(known: string | undefined, held: string | undefined): boolean {
  const [a, b] = [plainText(known ?? ""), plainText(held ?? "")];
  return !!a && !!b && (a.includes(b) || b.includes(a));
}
