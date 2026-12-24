/** "姓名-学校-岗位": which facts a posting wants in a subject or a file name, and those facts filled in. */

export type NamingField =
  "name" | "role" | "company" | "school" | "major" | "degree" | "phone" | "email" | "city" | "years";
export type NamingFacts = Partial<Record<NamingField, string>>;

export interface NamingPart {
  text: string;
  /** The fact this part asks for; `other` is one the app does not know. */
  field?: NamingField | "other";
}

/** Read in this order: "岗位编号" is not the role. */
const FIELDS: ReadonlyArray<readonly [NamingField | "other", string]> = [
  ["other", "(?:最快|最早|预计|可)?(?:到岗|入职|实习)(?:的)?(?:时间|日期|时长)|年级|届别|毕业(?:时间|年份)|性别|年龄|(?:应聘|申请)?(?:岗位|职位)?(?:编号|代码)|渠道|来源|内推码|推荐人|每周.{0,6}(?:天数|时间)|可?实习.{0,4}(?:天数|时长|时间)|(?:期望)?薪资|(?:job |reference )?(?:\\bid\\b|code|\\bref\\b)|start date"],
  ["role", "(?:应聘|申请|投递|意向|目标|求职|竞聘)?(?:的)?(?:X{2,}|某某?|\\*{2,}|_{2,})?(?:岗位|职位)(?:名称|意向)?|(?:应聘|求职|投递)(?:意向|方向)|(?:job |position |role )(?:title|name)|(?:job )?title|position|(?<![a-z])role(?![a-z])"],
  ["name", "(?:您的|你的|本人|真实)?姓名|(?:your |full |candidate )*name"],
  ["school", "(?:毕业|就读|所在|目前)?(?:的)?(?:学校|院校)(?:名称)?|(?:your )?(?:school|university)"],
  ["major", "(?:所学|就读)?专业(?:名称)?|\\bmajor\\b"],
  ["degree", "(?:最高)?(?:学历|学位)|\\bdegree\\b"],
  ["phone", "(?:联系|手机|移动)?(?:电话|手机)(?:号码?)?|联系方式|phone(?: number)?|mobile"],
  ["email", "(?:电子)?邮箱|email(?: address)?"],
  ["years", "(?:工作)?(?:年限|经验年限)|years of experience"],
  ["city", "(?:意向|工作|所在|期望)?(?:城市|地点)|(?<![a-z])(?:location|city)(?![a-z])"],
  ["company", "(?:应聘|投递)?(?:公司|单位)(?:名称)?|company(?: name)?"],
];
const KNOWN = new RegExp(FIELDS.map(([, words], index) => `(?<f${index}>${words})`).join("|"), "giu");
/** "岗位和姓名" asks for both of them, not for the word between them. */
const JOINED = /^\s*(?:[、,+＋&]|和|及|与|以及|并|and)+\s*$/iu;
/** "[Position]" only marks what to fill in; "【应聘岗位】" is how the subject should look. */
const MARKED = /\[([^[\]]+)\]|<([^<>]+)>|\{([^{}]+)\}/gu;
const SEPARATOR = /^[\s\-—–_+/&|·.、,，()（）【】[\]<>《》{}"“”'‘’*＋]*$/u;

/** The rule cut at the facts it names. */
export function namingRuleParts(rule: string): NamingPart[] {
  const text = rule.normalize("NFKC");
  const parts: NamingPart[] = [];
  let at = 0;
  for (const match of text.matchAll(KNOWN)) {
    parts.push({ text: text.slice(at, match.index) });
    const group = Object.entries(match.groups ?? {}).find(([, value]) => value !== undefined)![0];
    parts.push({ text: match[0], field: FIELDS[Number(group.slice(1))]![0] });
    at = match.index + match[0].length;
  }
  parts.push({ text: text.slice(at) });
  return parts.filter((part) => part.text);
}

/** Is this a rule with separators, and not a sentence that happens to hold one of the words? */
export function isNamingRule(rule: string, title = ""): boolean {
  const parts = namingRuleParts(rule);
  // "Name - Data Engineer": the job's own name is as fixed as a word, however long it is.
  const job = title.normalize("NFKC").replace(/\s*\([^()]*\)\s*$/u, "").trim().toLowerCase();
  const rest = (text: string): string => job ? text.toLowerCase().replaceAll(job, "") : text;
  return parts.some((part) => part.field)
    && parts.every((part) => part.field || SEPARATOR.test(rest(part.text)) || /^[^:：,，。;；]{1,8}$/u.test(rest(part.text)));
}

/** Fills in what is known. The rest stays in brackets, so nobody sends it by accident. */
export function fillNamingRule(rule: string, facts: NamingFacts): { text: string; missing: string[] } {
  const missing: string[] = [];
  const plain = rule.normalize("NFKC").replace(MARKED, (whole, ...inner: Array<string | undefined>) => {
    const words = inner.slice(0, 3).find((value) => value !== undefined)!;
    const parts = namingRuleParts(words);
    return parts.length === 1 && parts[0]!.field ? words : whole;
  });
  const text = namingRuleParts(plain).map((part) => {
    if (!part.field) return JOINED.test(part.text) ? "-" : part.text;
    const value = part.field === "other" ? undefined : facts[part.field]?.trim();
    if (value) return value;
    missing.push(part.text);
    return `[${part.text}]`;
  }).join("").replace(/\s*\+\s*/gu, "-").trim();
  return { text, missing };
}
