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
  ["name", "姓名|真实姓名|name|full name|legal name|full legal name"],
  ["chineseName", "中文名|中文姓名|姓名[(（]中文[)）]"],
  ["englishName", "英文名|英文姓名|姓名[(（]英文[)）]|english name"],
  ["firstName", "名|名字|first|first name|given names?|given name\\(s\\)|legal first name"],
  ["lastName", "姓|姓氏|last|last name|family name|surname|legal last name"],
  ["phone", "手机|手机号|手机号码|联系手机|联系电话|电话号码|电话|移动电话|phone|phone number|mobile|mobile number|mobile phone|mobile phone number"],
  ["dialCode", "区号|国家区号|国际区号|手机区号|电话区号|area code|country code|phone country code|country phone code|dialing code|change country|ländercode"],
  ["email", "邮箱|电子邮箱|电子邮件|邮箱地址|个人邮箱|联系邮箱|常用邮箱|e-?mail|e-?mail address|confirm (?:your )?e-?mail"],
  ["city", "所在城市|现居城市|现居住城市|居住城市|当前城市|目前所在城市|现居地|现居住地|当前所在地|current city|current location|location [(（]city[)）]|where do you live"],
  ["linkedin", "领英|linkedin(?: (?:url|profile|profile url|link))?"],
  ["github", "github(?: (?:url|profile|profile url|link))?"],
  ["website", "个人主页|个人网站|个人网址|website|personal website|personal site|(?:personal )?website(?: ?/ ?|, blog or | or )portfolio"],
  ["currentCompany", "当前公司|目前公司|目前所在公司|现公司|现任公司|当前就职公司|current company|current employer"],
  ["currentTitle", "当前职位|目前职位|现任职位|当前岗位|current title|current job title|current position|current role"],
  ["referralCode", "内推码|内部推荐码|referral code"],
  ["school", "学校|学校名称|毕业院校|毕业学校|就读学校|院校|school|university|school name|college ?/ ?university"],
  ["major", "专业|专业名称|所学专业|major|field of study|discipline"],
  ["degree", "学历|学位|degree"],
  ["highestDegree", "最高学历|最高学位|highest degree|highest level of education"],
  ["start", "(?:开始|起始|入学|入职)(?:时间|日期|年月)|start date|from"],
  ["end", "(?:结束|截止|终止|毕业|离职)(?:时间|日期|年月)|end date|graduation date|to"],
  ["company", "公司|公司名称|单位|单位名称|工作单位|company|company name|employer|organization"],
  ["role", "职位|职位名称|岗位|岗位名称|担任职位|职务|title|job title|position|role"],
];

const PATTERNS = NAMES.map(([key, names]) => [key, new RegExp(`^(?:${names})$`, "u")] as const);

/** The star, "(optional)", "please enter" and the like say nothing about what is asked. */
export function plainColumnName(name: string): string {
  return name.normalize("NFKC")
    .replace(/[*✱＊]|[(（]\s*(?:必填|选填|可选|required|optional)\s*[)）]/giu, " ")
    .replace(/\s+/gu, " ").trim()
    // "1. 姓名", "Q3. Email" and "一、基本信息" are numbered, not named otherwise.
    .replace(/^(?:q?\d{1,2}|[一二三四五六七八九十]{1,3})\s*[.、)]\s*(?=\p{L})/iu, "")
    .replace(/(?<=\S) required$/iu, "")
    .replace(/^(?:请(?:填写|输入|选择)(?:您的|你的)?|(?:please )?(?:enter|select|choose)(?: your)? )/iu, "")
    .replace(/\s*[:：]$/u, "").trim();
}

export function knownKeyOf(name: string): KnownKey | undefined {
  // Phone columns often name the code they expect: "手机号码 +86".
  const plain = plainColumnName(name).toLowerCase().replace(/\s*[(（]?\+86[)）]?$/u, "");
  const oneOf = (text: string) => PATTERNS.find(([, pattern]) => pattern.test(text))?.[0];
  // "姓名 Name" says the same in two languages.
  const [, chinese = "", other = ""] = /^([\p{Script=Han} ]+?)\s*[/|(-]?\s*([a-z][a-z' -]*)\)?$/u.exec(plain) ?? [];
  const keyOf = (text: string) => oneOf(text) ?? (chinese && text === plain && oneOf(chinese) === oneOf(other) ? oneOf(chinese) : undefined);
  // "本人手机号" and "Applicant first name" say whose it is on top.
  const mine = /^(?:您的?|你的?|本人的?|申请人|应聘者|候选人|考生|(?:your|applicant(?:'s)?|candidate(?:'s)?) )(.+)$/u.exec(plain)?.[1];
  const key = mine && !keyOf(plain) ? keyOf(mine) : undefined;
  return key ? /name$|^(?:phone|email|city)$/iu.test(key) ? key : undefined : keyOf(plain);
}
