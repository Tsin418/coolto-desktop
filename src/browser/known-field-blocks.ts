import { degreeRank, highestStudy } from "./known-degrees.js";
import { knownKeyOf, plainColumnName, type KnownKey } from "./known-field-names.js";
import type { KnownEducation, KnownWork } from "./known-field-values.js";
import { asksAboutOthers } from "./personal-question-words.js";

/** The title without its number, its star and what stands in brackets. */
export function plainTitle(section: string | undefined): string {
  return plainColumnName((section ?? "").replace(/^\s*(?:第[一二三四五六\d]步|step \d+)\s*[:：.、-]?/iu, "")).replace(/[(（【[][^)）】\]]*[)）】\]]/gu, " ")
    .replace(/\s*[#＃]?\s*\d+$/u, "").replace(/\s*[+＋]\s*(?:添加|新增|add\b).*$/iu, "").replace(/\s+/gu, " ").trim();
}

const PERSON = "家庭|家属|家长|亲属|监护|父亲|母亲|父母|配偶|伴侣|子女|随行|同行|联系人|推荐人|内推人|介绍人|证明人|担保人|见证人|法人|法定代表|招聘方|招聘负责|面试官|" +
  "登录|注册|订阅|" +
  "\\breferences?\\b|\\breferees?\\b|\\brefer(?:rer|ral|red| a)\\b|\\bfriends?\\b|\\bspouse\\b|\\bparents?\\b|\\bguardian\\b|" +
  "\\bdependa?ents?\\b|\\bdependants?\\b|\\b(?:co-?|additional |second |other |joint |another )applicants?\\b|\\brecruiter|\\bhiring (?:manager|team)\\b|\\bsupervisor\\b|" +
  "\\b(?:current|line|your|previous|former) manager\\b|\\b(?:agency|employer|company) (?:details|info\\w*|contact)\\b|^agency$|\\blandlord\\b|\\bwitness\\b|" +
  "\\bnewsletter\\b|\\bsubscribe\\b|\\btalent (?:community|network|pool)\\b|\\bjob alerts?\\b|\\b(?:sign|log) ?in\\b";
const SOMEBODY = new RegExp(PERSON, "iu");
const ROLE_OF_SOMEBODY = /^(?:直属|直接|现任|前任|指导|主要|部门)*(?:上级|领导|主管|同事|老师|导师|辅导员|队员|团员|HR|猎头|中介|房东)[一二三四五六]?(?:的?(?:信息|资料|情况|联系方式))?$|(?:人|人员|成员|者|方)(?:的?(?:信息|资料|情况|联系方式))?$/iu;
const OWN = new RegExp("^(?:(?:我|你|您|本人|个人|基本|基础|身份|申请人?|申请者|应聘者?|应聘人员?|求职者?|候选人|考生|报名人?|投递人?|联系|简历)的?)+(?:信息|资料|情况|方式|概况|档案|简历|表)*(?:填写|登记)?$|" +
  "^(?:填写|在线)(?:简历|信息|资料|申请表?)$|^(?:现居|居住|通讯|联系)?(?:地址|住址|居住信息)$|^(?:个人|社交|作品)?(?:链接|主页|账号|社交媒体)$|^(?:其他|补充|附加|更多)?(?:信息|问题)$|" +
  "^(?:(?:your|my|the|applicant|candidate|personal|basic|contact|general|profile)(?:'s)? )*(?:information|info|details?|data|profile|applicant|candidate|contact|about (?:you|yourself|me))$|" +
  "^(?:(?:home|current|your) )*(?:address|residence)$|^(?:(?:social|online|web|your|professional|media|website|&|and) )*(?:links?|profiles?|websites?)$|" +
  "^(?:(?:additional|other|further|supplementary|general|screening) )*(?:information|questions?)$|^(?:apply\\b|(?:(?:submit|complete|your|my|job|online|the) )*application\\b)", "iu");

/** The block of a column. Many forms title every question with its own name: that is no block. */
export function blockTitle({ section, name }: { section: string; name: string }): string {
  const title = plainTitle(section);
  return title.toLowerCase() === name || knownKeyOf(title) ? "" : title;
}

/** Whether a block is about somebody who is not the applicant, or about no application at all. */
export function isAboutSomebodyElse(section: string | undefined): boolean {
  const title = plainTitle(section);
  return SOMEBODY.test(title) || asksAboutOthers(title, "") || ROLE_OF_SOMEBODY.test(title) && !OWN.test(title);
}

/** "Name of the person who referred you" under a box that is only called "Name". */
export function hintsAtSomebodyElse(hint: string): boolean {
  return /\bof (?:the|your|an?) (?:\w+ )?(?:person|employee|friend|colleague|manager|supervisor|referrer|spouse|partner|parent|guardian|contact|company|office|school)\b|紧急联|(?:推荐|内推|介绍|联系|证明|担保|监护|负责)人|家长|父亲|母亲|配偶|上级|导师|辅导员/iu.test(hint);
}

const YEARS_OF_LIFE = "(?:高中|初中|中学|大专|专科|大学|本科|硕士|博士|研究生|最高|第一|全日制|在职|海外|国内)";
const EDUCATION = new RegExp(`^${YEARS_OF_LIFE}*(?:教育|学习|求学|就读|学历|学业)(?:/|与|和|及|、)?(?:培训)?(?:背景|经历|经验|履历|信息|情况|程度|史)?(?:阶段|期间)?$|^${YEARS_OF_LIFE}+(?:阶段|期间)$|` +
  "^(?:(?:your|my|highest|formal|academic|relevant|most recent|latest|high school|secondary|college|university|undergraduate|graduate|postgraduate|bachelor'?s?|master'?s?|doctoral) )*" +
  "(?:education(?:al)?|academics?|schooling|qualifications?)(?: (?:history|background|details?|information|experience|level))*(?: (?:&|and|/) (?:training|certifications?|qualifications?))?$", "iu");
const WORK = new RegExp("^(?:(?:主要|过往|既往|近期|最近|以往|全职|全部|校外|社会|相关|当前|目前|现任|上一份|第[一二三四五]段)的?)*(?:(?:工作|实习|任职|从业|职业|就业)(?:经历|经验)?[/与和及、或 ]*)+(?<=经历|经验)$|" +
  "^(?:工作|任职|从业|职业)(?:履历|背景|史)$|" +
  "^(?:(?:your|my|professional|relevant|previous|past|prior|current|recent|most recent|latest|other|full[ -]?time|paid|work|career|employment|internship|job) )*" +
  "(?:experiences?|(?:work|employment|job|career) (?:history|background|record)|employment|internships?|(?:current|(?:most )?recent|latest) (?:job|position|role|employer))$", "iu");

/** Undefined for a block that is no history of the applicant: a wish, a permit, a project, somebody else. */
export function historyKind(section: string | undefined): "education" | "work" | undefined {
  const title = plainTitle(section);
  return !title || isAboutSomebodyElse(section) ? undefined : EDUCATION.test(title) ? "education" : WORK.test(title) ? "work" : undefined;
}

const OLDEST_FIRST = /从(?:高中|初中|最低|低到高|早到晚)|由低到高|由远及近|\boldest first\b/iu;
const BELOW_COLLEGE = /高中|初中|中学|第一学历|\bhigh school\b|\bsecondary\b/iu;
const STAGES: ReadonlyArray<readonly [RegExp, number]> = [
  [/大专|专科/u, 1], [/本科|大学|\bundergraduate\b|\bcollege\b|\buniversity\b|\bbachelor/iu, 2],
  [/硕士|(?<!博士)研究生|(?<!under)(?:post)?graduate\b|\bmaster/iu, 3], [/博士|\bdoctoral\b/iu, 4],
];

/** The entries a block of the education can be about, newest first; `other`: it takes none away from the rest. */
export function studiesFor(section: string, all: readonly KnownEducation[], asksHighest: boolean): { entries: readonly KnownEducation[]; other?: true } {
  if (OLDEST_FIRST.test(section) || BELOW_COLLEGE.test(section)) return { entries: [] };
  if (asksHighest || /最高|\bhighest\b/iu.test(section)) return { entries: [highestStudy(all)].flatMap((entry) => entry ?? []), other: true };
  const stages = STAGES.filter(([is]) => is.test(section)).map(([, rank]) => rank);
  return { entries: stages.length === 1 ? all.filter(({ degree }) => degreeRank(degree) === stages[0]) : all };
}

const INTERN = /实习|\bintern(?:ship)?s?\b|\btrainee\b/iu;
const NOW = /当前|目前|现任|\bcurrent\b|\bpresent\b/iu;
const BEFORE = /上一份|\b(?:previous|prior)\b/iu;

/** `titles`: all blocks of the work history on the page, which say what belongs in the others. */
export function jobsFor(section: string, titles: readonly string[], all: readonly KnownWork[]): readonly KnownWork[] {
  if (OLDEST_FIRST.test(section)) return [];
  const both = /工作.*实习|实习.*工作/u.test(section);
  const internsApart = titles.some((title) => INTERN.test(title) && !/工作/u.test(title));
  return all.filter(({ role, end }) => (NOW.test(section) ? end === "present" : BEFORE.test(section) ? titles.some((title) => NOW.test(title)) && end !== "present" : true) &&
    (both || (INTERN.test(section) ? INTERN.test(role ?? "") : !internsApart || !INTERN.test(role ?? ""))));
}

export interface BlockColumn { key: KnownKey; section: string; name: string }

const personOf = (key: KnownKey): string => /name$/iu.test(key) ? "name" : ["phone", "email"].includes(key) ? key : "";
const RELATION = /^(?:与.{0,6}的?)?关系$|^称谓$|^relation(?:ship)?\b/iu;

/**
 * The columns that ask for the applicant. A title that says so is enough; of the others only the first
 * block that asks for a person counts. Everything else is left: a list of all other people has no end.
 */
export function applicantColumns<T extends BlockColumn>(columns: readonly T[], names: ReadonlyArray<{ section: string; name: string }>): T[] {
  const blocks = new Map<string, T[]>();
  for (const column of columns) {
    const title = blockTitle(column);
    blocks.set(title, [...blocks.get(title) ?? [], column]);
  }
  const asksHow = (title: string) => names.some(({ section, name }) => RELATION.test(name) && plainTitle(section) === title);
  const persons = (block: readonly T[] = []) => new Set(block.map(({ key }) => personOf(key)).filter(Boolean));
  const plain = blocks.get("") ?? [];
  const named = [...blocks].filter(([title]) => title && !isAboutSomebodyElse(title));
  const own = named.filter(([title]) => OWN.test(title)).map(([, block]) => block);
  const known = own.some((block) => persons(block).size) || persons(plain).size > 1 || persons(plain).has("name");
  const first = known ? undefined : named.find(([title, block]) => persons(block).size > 1 && !asksHow(title))?.[1];
  const titled = [...own, ...first ? [first] : []];
  const asked = persons(titled.flat());
  // One more box for an address, as of a newsletter, beside the block that asks for it already.
  const lone = persons(plain).size === 1 && asked.size > 1;
  return [...titled, lone ? plain.filter(({ key }) => !asked.has(personOf(key))) : plain].flatMap(beforeTheNext);
}

/** Two boxes of one name for a person ask for two persons; what follows the second may be about that one. */
function beforeTheNext<T extends BlockColumn>(block: readonly T[]): T[] {
  const again = block.findIndex((column, at) => personOf(column.key) === "name" &&
    block.slice(0, at).some(({ key, name }) => key === column.key && name === column.name));
  return again < 0 ? [...block] : block.slice(0, again).filter(({ key, name }) => key !== block[again]!.key || name !== block[again]!.name);
}
