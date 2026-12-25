import { headingKind, isPageButton, isRoleName, withoutFacts, ZH_PLACES } from "./posting-vocabulary.js";
import { hasBullet } from "./posting-lines.js";
import { englishPlace } from "./posting-place-en.js";

const LEGAL_ZH = /^[\p{Script=Han}\p{L}\p{N}（）()·&]{2,40}(?:有限责任公司|有限公司|股份公司|集团|事务所)(?:[（(][^()（）]{1,20}[)）])?(?:.{0,8}分公司)?$/u;
const LEGAL_EN = /^\p{Lu}[\p{L}\p{N}&.,' -]{1,60}\b(?:Inc|Ltd|LLC|Limited|Corp|Corporation|GmbH|PLC|plc)\.?$/u;
/** The line of the site that shows the posting, not of the employer. */
const SITE_LINE = /©|版权|ICP|备案|许可证|copyright|all rights reserved|技术支持/iu;
const NOTICE = /(?:20\d{2}\s*[年届]?)?(?:春季|秋季|校园|社会)*(?:诚聘|招聘)?(?:公告|启事|简章|信息)?$/u;
/** An agency writes for somebody else: its own name is on the page, the employer's often is not. */
const FOR_SOMEBODY = /代招|代聘|委托招聘|委托我|猎头|\b(?:our|my) client\b|(?:hiring|recruiting|searching) on behalf of/iu;
/** A link of a job site's menu, which is no word of the posting. */
const HUNTER_MENU = /^(?:我是)?猎头(?:顾问)?$/u;
/** Words before "招聘" that name no employer. */
const NOBODY = /^(?:.*(?:某|知名|头部|朋友|我们?|公司|客户|团队|部门|急|诚|高薪|内推|猎头|直|长期|大量|现|正在)|校园|社会|实习生?|(?:20)?\d{2}届?|春季|秋季|全国|官方|岗位|职位|人才)$/u;
const RANK = /^(?:专员|经理|主管|总监|顾问|助理|负责人|专家|实习生|组长|会)$/u;
const NAME = "\\p{Lu}[\\p{L}\\p{N}&.'’-]*(?: (?:\\p{Lu}[\\p{L}\\p{N}&.'’-]*|&|of|and)){0,3}";
const DEPARTMENT = /^(?:sales|marketing|engineering|design|product|operations|finance|people|legal|support|data|research|it|hr|customer success|human resources|研发|技术|产品|运营|市场|销售|财务|人事|行政|设计|职能)(?:部|中心)?$/iu;
/** A copied page speaks of its own site as well ("Join LinkedIn", "BOSS直聘是…"). As employers these need a label. */
const JOB_SITE = /^(?:linkedin|领英|indeed|glassdoor|ziprecruiter|monster|wellfound|greenhouse|lever|workday|jobsdb|boss ?直聘|猎聘网?|拉勾(?:招聘|网)?|智联(?:招聘)?|前程无忧|51job|脉脉|牛客网?|实习僧|看准网?|58同城|赶集(?:直招|网)?|应届生(?:求职网)?|国聘)$/iu;
/** A page with more names than this lists employers; it is not the posting of one. */
const MAX_NAMES = 40;
const NOT_A_NAME = /^(?:we|this|that|the|our|it|you|your|there|what|who|if|as|in|at|my|all|both|here|how|a|an)\b|\b(?:team|role|job|position|department|group|company|you|us|work|home|night|scale)$/iu;

/** "招" that hires: not 招商, 招标 or 招行, and still 招商务经理 and 招行政前台. */
export const HIRES = "诚聘|急聘|招聘|招募|诚招|急招|招(?!商(?!务)|标(?!注)|投(?!资|放|研)|募|待|租|行(?!政|业)|采(?!购)|聘|生(?!产|物|鲜))";
const HIRES_WHOM = new RegExp(`^(.{0,24}?)(?:${HIRES})([^，,。；;！!]{2,30})`, "u");

/** "山岚文化招新媒体编辑", "Northwind hiring Data Engineer in Singapore", "Engineer at Larkfield". */
export function splitHiring(line: string): { employer: string; role: string } | undefined {
  const zh = HIRES_WHOM.exec(line);
  // "市场部招市场专员，设计部招UI设计师" names two jobs.
  if (line.split(/[，,；;]/u).filter((part) => isRoleName(HIRES_WHOM.exec(part)?.[2] ?? "")).length > 1) return undefined;
  if (zh && !RANK.test(zh[2]!) && !/[，,。：:]/u.test(zh[1]!)) {
    // A chat message goes on with the facts: "招 后端开发工程师 base上海 3-5年".
    const role = zh[2]!.split(/\s+(?=base\b|坐标|\d|(?:北京|上海|深圳|广州|杭州|成都|南京|武汉|香港)(?![\p{Script=Han}]{3}))/iu)[0]!
      .replace(/\s*(?:[一二两三四五六七八九十\d]+|若干)\s*[名人]$/u, "").trim();
    if (isRoleName(role)) return { employer: zh[1]!.replace(/(?:正在|现|公开)$/u, "").trim(), role };
  }
  const en = new RegExp(`^(${NAME}) (?:is )?hiring (?:an? )?(\\p{Lu}.{2,80}?)(?: in \\p{Lu}[^|]*)?(?: \\|.*)?$`, "u").exec(line)
    ?? undefined;
  if (en && isRoleName(en[2]!)) return { employer: en[1]!, role: en[2]! };
  const at = new RegExp(`^(?:opportunity: |re: )?(\\p{Lu}[^.!?]{2,80}?) at (${NAME})$`, "iu").exec(line);
  return at && isRoleName(at[1]!) ? { employer: at[2]!, role: at[1]! } : undefined;
}

/** Words that describe the work, not who hires: "金融科技产品经理" names no employer. */
const FIELD = /^(?:金融|信息|互联网|人工智能|教育|汽车|医疗|消费|企业|前沿|高级|资深|投资|商业|私人|零售|对公|硬|数字|.{0,2}(?:高级|资深))/u;

/** Text read from a screenshot loses the space: "蓝鲸科技产品运营实习生". */
export function joinedEmployer(line: string): { employer: string; role: string } | undefined {
  const [, employer = "", role = ""] = /^([\p{Script=Han}A-Za-z]{2,10}?(?:科技|集团|公司|银行|证券|资本|传媒|股份))(?![部类线组])(.{3,30})$/u.exec(line) ?? [];
  return employer && !FIELD.test(employer) && !NOBODY.test(employer) && isRoleName(role) ? { employer, role } : undefined;
}

/** "云帆科技2027届校园招聘正式启动": the headline of a recruiting article names the employer. */
export function headlineEmployer(line: string): string | undefined {
  const name = /^[【\[]?([\p{Script=Han}A-Za-z]{2,16}?)[】\]]?\s*(?:(?:20)?\d{2}\s*[年届])?\s*(?:春季|秋季|暑期|寒假|校园|社会|日常)*(?:实习生?)?(?:校园招聘|校招|招聘|招募)(?:正式|公告|启事|简章|启动|开启|开始|来啦|啦|了|！|!|\s)*$/u.exec(line.trim())?.[1];
  return name && !NOBODY.test(name) && !JOB_SITE.test(name) && !DEPARTMENT.test(name) && !isRoleName(name) ? name : undefined;
}

/** What an employer's own name ends in, beside its registered form. */
const EMPLOYER_END = /(?:科技|网络|软件|信息|数据|智能|电子|传媒|文化|教育|银行|证券|保险|基金|医疗|医药|汽车|能源|集团|公司|研究院|大学|医院|Technologies|Technology|Labs?|Software|Systems|Inc\.?|Ltd\.?|LLC)$/u;
/** A part of a company or a sort of job, as postings also put beside the title. */
const NOT_EMPLOYER = /(?:部|组|线|方向|团队|事业群|事业部|中心|业务|平台|项目|校招|社招|实习|全职|兼职|远程|急聘|急招|外包|驻场|双休|[届级]|\d[Kk万]?)$/u;

/** "蓝鲸科技 深圳 20-35K" without the short facts behind the name. */
function besideFacts(value: string): string {
  return value.split(/\s+/u).filter((word) => withoutFacts(word) !== "").join(" ");
}

/** "【后端工程师】蓝鲸科技" and "后端工程师 - 蓝鲸科技": the title and, beside it, whose job it is. */
export function employerBesideTitle(line: string): { employer: string; role: string } | undefined {
  const boxed = /^[【\[](.{2,30}?)[】\]]\s*[-–—|｜·:：]?\s*(.{2,30})$/u.exec(line);
  const parts = boxed ? [boxed[1]!, boxed[2]!] : line.split(/\s+[-–—@]\s+|\s*[|｜–—]\s*|(?<=\p{Script=Han})[-@](?=\p{Script=Han})/u);
  if (parts.length !== 2) return undefined;
  const [left, right] = parts.map((part) => part.trim()) as [string, string];
  const [role, beside] = isRoleName(left) ? [left, right] : [right, left];
  const employer = besideFacts(beside);
  if (!isRoleName(role) || isRoleName(employer) || employer.length < 2 || employer.length > 30) return undefined;
  if (NOBODY.test(employer) || JOB_SITE.test(employer) || DEPARTMENT.test(employer) || NOT_EMPLOYER.test(employer)
    || ZH_PLACES.exec(employer)?.[0] === employer || headingKind(employer)) return undefined;
  return boxed && isRoleName(left) || EMPLOYER_END.test(employer) ? { employer, role } : undefined;
}

/** What a job is about: "Backend Engineer - Python", "Product Manager - Growth". Teams are spoken of like companies. */
const TEAM_OR_SKILL = /^(?:(?:the )?(?:growth|payments?|platform|infra(?:structure)?|security|mobile|web|front-?end|back-?end|full-?stack|core|ads|advertising|search|risk|fraud|compliance|logistics|enterprise|consumer|commercial|cloud|devops|analytics|insights|content|community|brand|partnerships?|pricing|identity|integrations?|monetization|retention|activation|onboarding|discovery|quality|trust (?:&|and) safety|observability|reliability|checkout|early careers|developer experience|internal tools|e-?commerce|fintech|crypto|gaming|healthcare|education|r&d|ai|ml|nlp|llms?|machine learning|computer vision|python|java|javascript|typescript|kotlin|swift|golang|go|rust|ruby|php|scala|c\+\+|c#|\.net|react|vue|angular|node(?:\.?js)?|ios|android|flutter|kubernetes|docker|terraform|aws|gcp|azure|sql|spark|kafka|linux|contract|permanent|temporary|internship|graduate|junior|senior|lead|principal|staff|evenings?|weekends?|nights?|emea|apac|europe|global|international)(?: (?:team|squad|group|area))?)$/iu;
const ABOUT_COMPANIES = "company|companies|business|start-?up|scale-?up|bank|platform|provider|firm|agency|studio|network|marketplace|app|organi[sz]ation|non-?profit|charity|leader|maker|manufacturer|publisher|retailer|brand";
/** Said of an employer and hardly of a team, a skill or a town. */
function introduces(line: string, name: string): boolean {
  if (TEAM_OR_SKILL.test(name) || englishPlace(name) !== undefined) return false;
  const word = name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  if (/\p{Script=Han}/u.test(name)) return new RegExp(`${word}(?:成立|创立|创办|致力于|专注于|是(?:一家|国内|全球|全国|中国|领先|行业))`, "u").test(line);
  return new RegExp([
    `(?:^|[.!?] )${word}(?:,[^.]{2,60},)? (?:is|was) (?:an?|one of|the)\\b[^.]{0,60}\\b(?:${ABOUT_COMPANIES})\\b`,
    `(?:^|[.!?] )${word} (?:(?:was |has )?(?:founded|raised|employs)|is (?:hiring|backed|headquartered|an equal opportunity))\\b`,
    `\\bAt ${word},? (?:we|our|you)\\b|\\b[Jj]oin(?:ing)? ${word}(?! ?,? ?(?:the|a|our)\\b)|(?:^|[.!?] )${word}['’]s (?:mission|vision|values|products?|customers|culture|founders?)\\b`,
  ].join("|"), "u").test(line);
}

/** "Product Manager - Monzo": a plain name beside the title is the employer when the posting introduces it. */
export function employerSpokenOf(title: string, lines: readonly string[]): { employer: string; role: string } | undefined {
  const [role = "", employer = "", ...more] = title.split(/\s+[-–—|｜@]\s+/u).map((part) => part.trim());
  if (more.length || /\b(?:team|squad|group|area)$/iu.test(employer) || !isRoleName(role) || employer.length < 2 || isRoleName(employer) || NOBODY.test(employer) || JOB_SITE.test(employer)
    || DEPARTMENT.test(employer) || NOT_EMPLOYER.test(employer) || ZH_PLACES.exec(employer)?.[0] === employer || headingKind(employer)) return undefined;
  return lines.some((line) => !line.includes(title) && introduces(line, employer)) ? { employer, role } : undefined;
}

/** "蓝鲸科技 产品实习生" and "产品实习生 - 蓝鲸科技" in a list of openings: each line has its own employer. */
export function entryEmployer(line: string): { employer: string; role: string } | undefined {
  const beside = employerBesideTitle(line);
  if (beside) return beside;
  const [, employer = "", role = ""] = /^(\S{4,16})\s+(.+)$/u.exec(line) ?? [];
  return /\p{Script=Han}/u.test(employer) && EMPLOYER_END.test(employer) && !FIELD.test(employer) && !NOBODY.test(employer) && !isRoleName(employer) && isRoleName(role)
    ? { employer, role } : undefined;
}

export function writesForSomebody(lines: readonly string[]): boolean {
  return lines.some((line) => FOR_SOMEBODY.test(line) && !HUNTER_MENU.test(line.trim()));
}

/** A registered name on a line of its own is the employer's; two of them are nobody's for sure. */
export function legalCompanyName(line: string): string[] {
  if (line.length > 120 || SITE_LINE.test(line) || hasBullet(line)) return [];
  const parts = [line, ...line.split(/\s+/u)].map((part) => part.replace(/[：:]$/u, "").replace(NOTICE, "").trim());
  const name = parts.find((part) => part.length >= 5 && (LEGAL_ZH.test(part) || LEGAL_EN.test(part))
    && !NOBODY.test(part.replace(/(?:有限责任公司|有限公司|股份公司|集团|事务所).*$/u, "")));
  return name ? [name] : [];
}

/**
 * Without a label or a registered name the employer has to be named twice: where postings put it
 * (beside the title, "About …", "… is an equal opportunity employer"), and once more in a sentence.
 */
export function employerNamedTwice(lines: readonly string[], title: string | undefined): string | undefined {
  const placed = new Map<string, number>();
  const add = (value: string | undefined, line: number) => {
    const name = value?.trim() ?? "";
    if (name.length >= 2 && !NOT_A_NAME.test(name) && !JOB_SITE.test(name) && !DEPARTMENT.test(name) && !NOBODY.test(name) && !isRoleName(name)
      && !headingKind(name) && !isPageButton(name) && ZH_PLACES.exec(name)?.[0] !== name) placed.set(name, line);
  };
  const at = title ? lines.findIndex((line) => line.includes(title)) : -1;
  for (const [index, line] of lines.entries()) {
    add(splitHiring(line.replace(/^[^|｜:：]{1,10}[|｜:：]\s*/u, ""))?.employer, index);
    add(new RegExp(`^About (${NAME})$`, "u").exec(line)?.[1], index);
    add(/^关于(\p{L}[\p{L}\p{N}]{1,15})$/u.exec(line)?.[1], index);
    add(new RegExp(`(?:^|[.!?] )(${NAME}) is an equal opportunity`, "u").exec(line)?.[1], index);
    if (at >= 0 && Math.abs(index - at) <= 4 && line.length <= 60 && index !== at) add(line.split(/[·•|｜]/u)[0], index);
  }
  if (placed.size > MAX_NAMES) return undefined;
  const sure = [...placed].filter(([name, own]) => lines.some((line, index) => index !== own && speaksOf(line, name)));
  return sure.length === 1 ? sure[0]![0] : undefined;
}

/** A sentence whose subject is the employer; a word that merely occurs again proves nothing. */
function speaksOf(line: string, name: string): boolean {
  const word = name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return /\p{Script=Han}/u.test(name)
    ? new RegExp(`(?:加入|关于|来自|在)${word}|${word}(?:是|成立|创立|创办|致力|专注|拥有|为)`, "u").test(line)
    : new RegExp(`(?:\\b(?:At|Join|join|joining|at|About) ${word}\\b|(?:^|[.!?] )${word}(?:'s|’s| (?:is|was|has|makes|builds|helps|provides|offers|runs|develops|creates|operates|works)\\b))`, "u").test(line);
}
