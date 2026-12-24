/** More than any resume holds; a longer file is read part by part. */
const MAX_RESUME_CHARS = 10_000;
const MAX_HEADING_CHARS = 40;

const EDUCATION = /^(?:教育(?:背景|经历|经验|信息|情况)?|教育(?:及|与|和|\/)?培训(?:背景|经历)?|学历(?:背景|信息)?|学习经历|education(?:al)?(?:background|experience|andtraining|history)?|academicbackground)$/u;
const WORK = /^(?:(?:主要|相关|过往|全职)?(?:工作|实习|职业|任职|从业|实践)(?:(?:与|和|及|\/)?(?:工作|实习|实践|项目))?(?:经历|经验|背景)|(?:relevant|work|professional|internship|employment|industry|selected)?(?:and(?:leadership|research|volunteer|project|internship|teaching))?experiences?|(?:employment|work|career)history|employment|internships?)$/u;
const OTHER = /^(?:(?:项目|科研|研究|校园|校内|社团|学生工作|社会|实践|竞赛|志愿|培训|海外)(?:实践|活动|工作|服务)?(?:经历|经验)|(?:个人|基本|联系)(?:信息|资料|方式|简介|总结|优势|评价)|联系方式|求职意向|求职目标|自我(?:评价|介绍|描述)|(?:专业|职业|个人|核心)?技能(?:特长|证书|清单|与证书|及证书|与工具)?|核心能力|荣誉(?:奖项|证书|奖励)?|(?:获奖|所获)(?:情况|经历|荣誉|奖项)|奖项(?:荣誉|证书)?|(?:资格)?证书|语言能力|作品集?|论文(?:发表)?|发表论文|(?:selected|personal|academic|key)?projects?(?:experience)?|(?:technical|core|key|professional)?skills?(?:andinterests|andtools)?|(?:professional|career|executive)?(?:summary|profile|objective)|(?:honou?rs|awards)(?:and(?:awards|honou?rs))?|certifications?|publications?|languages?|interests|activities|leadership(?:experience)?|volunteer(?:ing|experience)?|contact)$/u;
/** What an employer asks for. "岗位职责" is not here: resumes use it inside a job. */
const JOB_POSTING = /^(?:任职(?:要求|资格|条件)|(?:岗位|职位|招聘)要求|应聘条件|加分项|(?:薪资|福利)待遇|职位诱惑|公司福利|投递方式|(?:job)?requirements|(?:minimum|basic|preferred|required)qualifications|whatyou(?:ll|will)do|whatwe(?:re)?(?:arelookingfor|offer|lookingfor)|abouttherole|howtoapply|benefits)$/u;

const EMAIL = /[\w.+-]+\s?@\s?[\w-]+(?:\.[\w-]+)+/u;
const PHONE = /(?<!\d)(?:1[3-9]\d(?:[\s-]?\d){8}|0\d{2,3}-\d{7,8}|\+\d{1,3}[\s-]?\(?\d{2,4}\)?(?:[\s-]?\d{2,4}){2,3}|\(\d{3}\)\s?\d{3}[\s-]\d{4}|\d{3}-\d{3}-\d{4})(?!\d)/u;

/** A resume can use these words inside a job; without a period of time in it, it is a posting or a form. */
const POSTING_WORDS = /(?:岗位|工作|职位)(?:职责|描述|内容|详情)|招聘|诚聘|急聘|应聘|投递|薪资|薪酬|月薪|年薪|responsibilities|we(?: are|'re) (?:hiring|looking)|\d\+?\s*(?:years|yrs)|\b(?:hr|jobs?|careers?|recruit\w*)@/iu;
const POSTING_ASKS = /(?:岗位|工作|职位)(?:职责|描述|要求|详情)|招聘|诚聘|急聘|we(?: are|'re) (?:hiring|looking)|job description/iu;
const PERIOD = /(?:19|20)\d{2}(?:\s*[./年-]\s*\d{1,2}(?!\d)\s*[月日]?){0,2}\s*年?\s*(?:-|–|—|~|至|到|to)\s*(?:[a-z]{3,9}\.?\s*|\d{1,2}\s*[./]\s*)?(?:(?:19|20)\d{2}|至今|现在|今|present|now|current)/iu;

/** "一、", "(二)", "3." and "II." in front of a heading. */
const NUMBERING = /^[\s\p{P}\p{S}\d]*(?:(?:[一二三四五六七八九十]{1,3}|[ivx]{1,4})\s*[.,、:)]\s*)?/iu;
const REMARK = /\s*\([^()]*\)\s*$/u;
/** "学历：本科" and "工作经验：3 年" are facts in a list, not sections. */
const FIELD_VALUE = /^(?:\d{1,2}(?!\d)|[一二三四五六七八九十]+年|不限|无|统招|全日制|本科|专科|大专|硕士|博士|研究生|bachelor|master|ph\.?d|degree)/iu;

/**
 * True only for a file that is surely the user's kind of resume: short, with a way to reach the
 * person, an education or a work section and one more, and nothing that an employer writes.
 * Everything else is handled as long material, which loses nothing.
 */
export function looksLikeResume(input: string): boolean {
  const text = input.normalize("NFKC");
  if (!text.trim() || text.length > MAX_RESUME_CHARS) return false;
  if (!EMAIL.test(text) && !PHONE.test(text)) return false;
  if (POSTING_WORDS.test(text) && !PERIOD.test(text)) return false;
  const found = new Set<"education" | "work" | "other">();
  let sections = 0;
  for (const line of text.split(/\n/u)) {
    const { alone, before, isField } = headingsOf(line);
    if ([...alone, ...before].some((heading) => JOB_POSTING.test(heading))) return false;
    sections += alone.some(kindOf) ? 1 : 0;
    for (const heading of isField ? alone : [...alone, ...before]) {
      const kind = kindOf(heading);
      if (kind) found.add(kind);
    }
  }
  // "教育背景：某某大学" also stands in a letter; a resume has at least one section of its own.
  return found.size >= 2 && sections > 0;
}

/** What an employer wrote, not the user: the headings of a posting, or its words and no time of the user's own. */
export function looksLikeJobPosting(input: string): boolean {
  const text = input.normalize("NFKC");
  if (looksLikeResume(text)) return false;
  // "任职要求" and its like head no part of a resume, so the dates beside them are the posting's own.
  const headed = text.split(/\n/u).some((line) => {
    const { alone, before } = headingsOf(line);
    return [...alone, ...before].some((heading) => JOB_POSTING.test(heading));
  });
  return headed || !PERIOD.test(text) && POSTING_ASKS.test(text);
}

function kindOf(heading: string): "education" | "work" | "other" | undefined {
  return EDUCATION.test(heading) ? "education" : WORK.test(heading) ? "work" : OTHER.test(heading) ? "other" : undefined;
}

/**
 * "教 育 背 景", "■ Work Experience", "一、教育背景（本科）" and "教育背景 EDUCATION" are headings that
 * stand alone, and so is one with the text beside it. `before` is what stands before a colon.
 */
function headingsOf(line: string): { alone: string[]; before: string[]; isField: boolean } {
  const trimmed = line.trim().replace(NUMBERING, "");
  const [label, ...rest] = trimmed.split(/[:|]/u);
  const value = rest.join(":").trim();
  // "教育背景 | EDUCATION" names one section twice.
  const whole = !value || kindOf(compact(value)) ? [trimmed.replace(REMARK, ""), label!] : [];
  return {
    alone: namesOf([...whole, ...besideText(trimmed)]),
    before: value ? namesOf([label!]) : [],
    isField: FIELD_VALUE.test(value),
  };
}

/** The heading of a line that goes on with the text of its section. */
function besideText(line: string): string[] {
  const words = line.split(/\s+/u);
  if (words.length < 2) return [];
  if (/^\p{Script=Han}{4,8}$/u.test(words[0]!)) return [words[0]!];
  const capitals = words.findIndex((word) => !/^[A-Z&/]+$/u.test(word));
  const count = Math.min(4, capitals < 0 ? words.length : capitals);
  return Array.from({ length: count }, (_, index) => words.slice(0, index + 1).join(" "));
}

function namesOf(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.length <= MAX_HEADING_CHARS).flatMap((value) => {
    const plain = compact(value);
    const chinese = compact(value.replace(/[A-Za-z&]+/gu, ""));
    const english = compact(value.replace(/\p{Script=Han}+/gu, ""));
    return plain === chinese || plain === english ? [plain] : [plain, chinese];
  }).filter(Boolean))];
}

function compact(value: string): string {
  return value.toLowerCase().replace(/&/gu, "and").replace(/[^\p{L}/]/gu, "").replace(/^\/|\/$/gu, "");
}
