/**
 * Splits a pasted job posting into requirement lines without a model, so a job added by hand can
 * still be matched. Every line is copied from the text as it stands; nothing is reworded.
 */
export interface JdRequirementLines {
  /** What the posting asks for, duties included. */
  required: string[];
  /** What it calls an advantage. */
  preferred: string[];
}

export interface JdTextHints {
  title?: string;
  company?: string;
  location?: string;
  sourceUrl?: string;
}

type Section = "required" | "preferred" | "other";

export const MAX_JD_REQUIREMENT_LINES = 50;
export const MAX_JD_REQUIREMENT_LENGTH = 500;

const HEADINGS: ReadonlyArray<readonly [Section, RegExp]> = [
  ["preferred", /^(?:加分项?|加分条件|优先(?:条件|项|考虑)?|有以下.{0,6}(?:优先|加分)|nice[\s-]to[\s-]haves?|preferred(?: qualifications| skills| experience)?|bonus(?: points)?|(?:it'?s )?a plus|desirable|(?:it would be |even )?(?:great|better) if you(?: have)?|extra credit)$/iu],
  ["required", /^(?:(?:岗位|职位|任职|工作|能力|技能|基本|硬性)?(?:要求|资格|条件|职责|内容|描述)|任职(?:要求|资格|条件)|主要职责|工作职责|你(?:需要|将负责|要做的事?)|我们(?:希望|期待)你|(?:key |main |your |job |minimum |basic |required )?(?:requirements|responsibilities|qualifications|skills|duties)|what you(?:'|’)?ll (?:do|bring|need)|what you will (?:do|bring|need)|(?:what|who) (?:we(?:'|’)?re|we are) (?:looking for|seeking)|(?:what|who) we (?:look for|seek|need|want|expect)|what you have|about you|your (?:profile|background|experience|skills)|who you are|must[\s-]haves?)$/iu],
  ["other", /^(?:公司(?:介绍|简介|福利)|关于我们|团队(?:介绍|简介)|(?:薪资|薪酬)?福利(?:待遇)?|薪资(?:待遇|范围)?|我们提供|工作(?:地点|地址|时间)|联系方式|投递方式|面试流程|about (?:us|the company|the team)|benefits|perks|what we offer|why (?:join )?(?:us|[\p{L}\p{N}. ]{2,30})\??|(?:pay|salary|compensation)(?: range)?|total rewards|our (?:values|culture|mission|team)|interview process|compensation|salary|location|how to apply|equal opportunity.*)$/iu],
];
const BULLET = /^\s*(?:[-*•·●▪◦‣–—]+|\(?\d{1,2}\s*[.、．)）:：]|[（(]\d{1,2}[)）]|[一二三四五六七八九十]{1,3}[、.．]|[①-⑳])\s*/u;
const PREFERRED_LINE = /优先|加分|更佳|nice to have|preferred|\ba plus\b|\bbonus\b/iu;

export function splitRequirementLines(rawText: string): JdRequirementLines {
  const lines = physicalLines(rawText);
  const sectioned = readSections(lines);
  // Without any heading, only what the posting itself lists is certain to be a requirement.
  const found = sectioned ?? lines.filter((line) => BULLET.test(line))
    .map((line) => ({ section: "required" as Section, text: withoutBullet(line) }));
  const result: JdRequirementLines = { required: [], preferred: [] };
  const seen = new Set<string>();
  for (const { section, text } of found) {
    if (section === "other" || text.length < 2 || seen.has(text)) continue;
    if (seen.size >= MAX_JD_REQUIREMENT_LINES) break;
    seen.add(text);
    const target = section === "preferred" || PREFERRED_LINE.test(text) ? "preferred" : "required";
    result[target].push(text.slice(0, MAX_JD_REQUIREMENT_LENGTH));
  }
  return result;
}

/** Values the posting labels itself, such as "公司：…"; an unlabelled one is left to the user. */
export function readJdTextHints(rawText: string): JdTextHints {
  const labelled = (names: string): string | undefined => {
    const match = new RegExp(`^[\\s#*【\\[]*(?:${names})[\\]】*]*\\s*[:：]\\s*(.{1,120}?)\\s*$`, "imu").exec(rawText);
    return match?.[1]?.replace(/[*】\]]+$/u, "").trim() || undefined;
  };
  const title = labelled("职位名称|岗位名称|招聘职位|招聘岗位|职位|岗位|job title|position|role");
  const company = labelled("公司名称|公司|企业|company");
  const location = labelled("工作地点|工作地址|办公地点|工作城市|地点|城市|location");
  const sourceUrl = /https?:\/\/[^\s<>"'，。；）)】]+/iu.exec(rawText)?.[0];
  return {
    ...(title ? { title } : {}), ...(company ? { company } : {}),
    ...(location ? { location } : {}), ...(sourceUrl ? { sourceUrl } : {}),
  };
}

function readSections(lines: readonly string[]) {
  const found: Array<{ section: Section; text: string }> = [];
  let section: Section | undefined;
  for (const line of lines) {
    const { heading, rest } = readHeading(line);
    if (heading) section = heading;
    const text = withoutBullet(heading ? rest : line);
    if (section && text) found.push({ section, text });
  }
  return section ? found : undefined;
}

function readHeading(line: string): { heading?: Section; rest: string } {
  const colon = /[:：]/u.exec(line);
  const head = colon ? line.slice(0, colon.index) : line;
  const name = head.replace(BULLET, "").replace(/^[\s#*【\[]+|[\s*】\]]+$/gu, "");
  const heading = HEADINGS.find(([, pattern]) => pattern.test(name))?.[0];
  return heading ? { heading, rest: colon ? line.slice(colon.index + 1) : "" } : { rest: line };
}

/** One paragraph often holds a whole numbered list: "1、…；2、…". */
function physicalLines(rawText: string): string[] {
  return rawText.replace(/\r\n?/gu, "\n").split("\n")
    .flatMap((line) => line.split(/(?<=[；;。.])\s*(?=(?:\d{1,2}\s*[、．)）]|\d{1,2}\.\s|[（(]\d{1,2}[)）]))/u))
    .map((line) => line.trim())
    .filter(Boolean);
}

function withoutBullet(line: string): string {
  return line.replace(BULLET, "").replace(/[；;，,]+$/u, "").trim();
}
