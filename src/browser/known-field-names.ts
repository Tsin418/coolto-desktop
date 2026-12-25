/**
 * The column names that say exactly one thing about the applicant. A name is compared as a whole, so
 * "紧急联系人电话" or "Referrer email" never counts as the phone or the mail address of the user.
 */
export type KnownKey =
  | "name" | "chineseName" | "englishName" | "firstName" | "lastName" | "phone" | "dialCode" | "email" | "city"
  | "linkedin" | "github" | "website" | "currentCompany" | "currentTitle" | "referralCode"
  | "school" | "major" | "degree" | "highestDegree" | "start" | "end" | "company" | "role";

/** Full-match patterns over a cleaned, lower-case name. */
const NAMES: ReadonlyArray<readonly [KnownKey, string]> = [
  ["name", "姓名|您的姓名|你的姓名|name|full name|your name|legal name|full legal name"],
  ["chineseName", "中文名|中文姓名|姓名[(（]中文[)）]"],
  ["englishName", "英文名|英文姓名|姓名[(（]英文[)）]|english name"],
  ["firstName", "名|名字|first|first name|given name|legal first name"],
  ["lastName", "姓|姓氏|last|last name|family name|surname|legal last name"],
  ["phone", "手机|手机号|手机号码|联系手机|联系电话|电话号码|电话|移动电话|phone|phone number|mobile|mobile number|mobile phone|mobile phone number"],
  ["dialCode", "区号|国家区号|国际区号|手机区号|电话区号|country code|phone country code|dialing code|change country|ländercode"],
  ["email", "邮箱|电子邮箱|电子邮件|邮箱地址|个人邮箱|联系邮箱|常用邮箱|e-?mail|e-?mail address|confirm (?:your )?e-?mail"],
  ["city", "所在城市|现居城市|现居住城市|居住城市|当前城市|目前所在城市|现居地|当前所在地|current city|current location|location [(（]city[)）]|where do you live"],
  ["linkedin", "领英|linkedin(?: (?:url|profile|profile url|link))?"],
  ["github", "github(?: (?:url|profile|profile url|link))?"],
  ["website", "个人主页|个人网站|个人网址|website|personal website|personal site|(?:personal )?website(?: ?/ ?|, blog or | or )portfolio"],
  ["currentCompany", "当前公司|目前公司|现公司|现任公司|当前就职公司|current company|current employer"],
  ["currentTitle", "当前职位|目前职位|现任职位|当前岗位|current title|current job title|current position|current role"],
  ["referralCode", "内推码|内部推荐码|referral code"],
  ["school", "学校|学校名称|毕业院校|毕业学校|就读学校|院校|school|university|school name|college ?/ ?university"],
  ["major", "专业|专业名称|所学专业|major|field of study|discipline"],
  ["degree", "学历|学位|degree"],
  ["highestDegree", "最高学历|最高学位|highest degree|highest level of education"],
  ["start", "开始时间|开始日期|入学时间|入学日期|入职时间|入职日期|start date|from"],
  ["end", "结束时间|结束日期|毕业时间|毕业日期|离职时间|离职日期|end date|graduation date|to"],
  ["company", "公司|公司名称|单位|单位名称|工作单位|company|company name|employer|organization"],
  ["role", "职位|职位名称|岗位|岗位名称|担任职位|title|job title|position|role"],
];

const PATTERNS = NAMES.map(([key, names]) => [key, new RegExp(`^(?:${names})$`, "u")] as const);

/** The star, "(optional)", "please enter" and the like say nothing about what is asked. */
export function plainColumnName(name: string): string {
  return name.normalize("NFKC")
    .replace(/[*✱＊]|[(（]\s*(?:必填|选填|可选|required|optional)\s*[)）]/giu, " ")
    .replace(/\s+/gu, " ").trim()
    .replace(/(?<=\S) required$/iu, "")
    .replace(/^(?:请(?:填写|输入|选择)(?:您的|你的)?|(?:please )?(?:enter|select|choose)(?: your)? )/iu, "")
    .replace(/\s*[:：]$/u, "").trim();
}

export function knownKeyOf(name: string): KnownKey | undefined {
  // Phone columns often name the code they expect: "手机号码 +86".
  const plain = plainColumnName(name).toLowerCase().replace(/\s*[(（]?\+86[)）]?$/u, "");
  return PATTERNS.find(([, pattern]) => pattern.test(plain))?.[0];
}

/** Blocks about somebody else: nothing of the user's own details belongs there. */
export const OTHERS_BLOCK = /紧急|联系人|推荐人|内推人|家属|家庭|亲属|父亲|母亲|配偶|证明人|担保人|\b(?:referee|references?|emergency|referrer|recruiter|hiring manager|parent|spouse)\b/iu;
export const EDUCATION_BLOCK = /教育|学历|就读|education|academic/iu;
export const WORK_BLOCK = /工作|实习|任职|employment|work|experience/iu;
export const PROJECT_BLOCK = /项目|project|校园|志愿|volunteer/iu;
