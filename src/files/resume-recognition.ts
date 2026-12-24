/** More than any resume holds; a longer file is read part by part. */
const MAX_RESUME_CHARS = 10_000;
const MAX_HEADING_CHARS = 40;

const EDUCATION = /^(?:教育(?:背景|经历|经验|信息|情况)?|学历(?:背景|信息)?|学习经历|education(?:al)?(?:background|experience|andtraining|history)?|academicbackground)$/u;
const WORK = /^(?:(?:工作|实习|职业|任职|从业|实践)(?:(?:与|和|及|\/)?(?:工作|实习|实践|项目))?(?:经历|经验|背景)|(?:relevant|work|professional|internship|employment|industry|selected)?experiences?|(?:employment|work|career)history|employment|internships?)$/u;
const OTHER = /^(?:(?:项目|科研|研究|校园|校内|社团|学生工作|社会|实践|竞赛|志愿|培训|海外)(?:实践|活动|工作|服务)?(?:经历|经验)|(?:个人|基本|联系)(?:信息|资料|方式|简介|总结|优势|评价)|联系方式|求职意向|求职目标|自我(?:评价|介绍|描述)|(?:专业|职业|个人|核心)?技能(?:特长|证书|清单|与证书|及证书|与工具)?|核心能力|荣誉(?:奖项|证书|奖励)?|(?:获奖|所获)(?:情况|经历|荣誉|奖项)|奖项(?:荣誉|证书)?|(?:资格)?证书|语言能力|作品集?|论文(?:发表)?|发表论文|(?:selected|personal|academic|key)?projects?(?:experience)?|(?:technical|core|key|professional)?skills?(?:andinterests|andtools)?|(?:professional|career|executive)?(?:summary|profile|objective)|(?:honou?rs|awards)(?:and(?:awards|honou?rs))?|certifications?|publications?|languages?|interests|activities|leadership(?:experience)?|volunteer(?:ing|experience)?|contact)$/u;
/** What an employer asks for. "岗位职责" is not here: resumes use it inside a job. */
const JOB_POSTING = /^(?:任职(?:要求|资格|条件)|(?:岗位|职位|招聘)要求|应聘条件|加分项|(?:薪资|福利)待遇|职位诱惑|公司福利|投递方式|(?:job)?requirements|(?:minimum|basic|preferred|required)qualifications|whatyou(?:ll|will)do|whatwe(?:re)?(?:arelookingfor|offer|lookingfor)|abouttherole|howtoapply|benefits)$/u;

const EMAIL = /[\w.+-]+\s?@\s?[\w-]+(?:\.[\w-]+)+/u;
const PHONE = /(?<!\d)(?:1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}|\+\d{1,3}[\s-]?\(?\d{2,4}\)?(?:[\s-]?\d{2,4}){2,3}|\(\d{3}\)\s?\d{3}[\s-]\d{4}|\d{3}-\d{3}-\d{4})(?!\d)/u;

/**
 * True only for a file that is surely the user's kind of resume: short, with a way to reach the
 * person, an education or a work section and one more, and nothing that an employer writes.
 * Everything else is handled as long material, which loses nothing.
 */
export function looksLikeResume(text: string): boolean {
  if (!text.trim() || text.length > MAX_RESUME_CHARS) return false;
  if (!EMAIL.test(text) && !PHONE.test(text)) return false;
  const found = new Set<"education" | "work" | "other">();
  for (const line of text.split(/\n/u)) {
    for (const heading of headingsOf(line)) {
      if (JOB_POSTING.test(heading)) return false;
      if (EDUCATION.test(heading)) found.add("education");
      else if (WORK.test(heading)) found.add("work");
      else if (OTHER.test(heading)) found.add("other");
    }
  }
  return found.size >= 2;
}

/** "教 育 背 景", "■ Work Experience", "专业技能：Go" and "教育背景 EDUCATION" are all headings. */
function headingsOf(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  const beforeColon = trimmed.split(/[:：|｜]/u)[0]!;
  const candidates = trimmed.length <= MAX_HEADING_CHARS ? [trimmed, beforeColon] : [beforeColon];
  return [...new Set(candidates.filter((value) => value.length <= MAX_HEADING_CHARS).flatMap((value) => {
    const plain = compact(value);
    const chinese = compact(value.replace(/[A-Za-z&]+/gu, ""));
    const english = compact(value.replace(/\p{Script=Han}+/gu, ""));
    return plain === chinese || plain === english ? [plain] : [plain, chinese];
  }).filter(Boolean))];
}

function compact(value: string): string {
  return value.toLowerCase().replace(/&/gu, "and").replace(/[^\p{L}/]/gu, "").replace(/^\/|\/$/gu, "");
}
