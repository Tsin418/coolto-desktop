/** Line breaks and spacing of a mail change when it is copied; its words do not. */
export function comparable(value: string): string {
  return value.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
}

const LEGAL_FORM = /(?:(?:股份)?有限(?:责任)?公司|集团|公司|,?\s*\b(?:inc|ltd|llc|llp|plc|corp|co|gmbh|ag|limited|group|holdings|pte|pvt|pty|technologies)\b\.?)\s*$/iu;
const REGION = /^(?:中国|北京|上海|广州|深圳|杭州|南京|成都|武汉|西安|苏州|天津|重庆|厦门|长沙|合肥|青岛|宁波|济南|郑州|浙江|江苏|广东|山东|四川|湖北|湖南|福建|安徽)(?:省|市)?/u;
/** What a company adds to its brand in the register and leaves out of its mails. */
const TRADE = /(?:网络科技|信息技术|智能科技|计算机系统|电子商务|互联网|科技|网络|技术|软件|信息|娱乐|传媒|文化|控股|实业|发展|咨询|服务)$/u;
/** A shorter rest could be any word of the mail. */
const SHORTEST = 3;

/** The names a mail may use for a company: 蓝鲸互动娱乐股份有限公司 signs as 蓝鲸互动. */
export function companyNames(companyName: string): string[] {
  let name = companyName.normalize("NFKC").replace(/\([^)]*\)/gu, "").replace(/\s+/gu, " ").trim();
  const names: string[] = [];
  const shorten = (pattern: RegExp): boolean => {
    const next = name.replace(pattern, "").trim();
    if (next === name || [...next].length < SHORTEST) return false;
    name = next;
    names.push(name);
    return true;
  };
  while (shorten(LEGAL_FORM)) { /* Co., Ltd. */ }
  if (names.length === 0 || [...name].length >= SHORTEST) names.push(name);
  shorten(REGION);
  while (shorten(TRADE)) { /* 智能科技 */ }
  return [...new Set(names.length > 0 ? names : [companyName.trim()])].filter(Boolean);
}

/** Meeting, form and map tools carry the names of large employers; whoever uses them is not one. */
const TOOLS = new RegExp([
  "腾讯(?:会议|文档|问卷|地图)|(?:飞书|钉钉)(?:视频)?会议|\\btencent meeting\\b|\\bgoogle (?:meet|maps|docs|forms|calendar)\\b|\\bmicrosoft (?:teams|forms|outlook)\\b",
  "\\b(?:meeting|docs|wj|map|maps|meet|forms?|calendar|teams|outlook)\\.(?:tencent|qq|google|microsoft|live|office|alibaba|dingtalk|baidu)\\.com",
].join("|"), "giu");

/** Whether a mail names the company, with or without its legal form and a remark in brackets. */
export function namesCompany(mail: readonly string[], companyName: string): boolean {
  return companyFinder(mail)(companyName);
}

/** The same for many companies: a tracker can hold a thousand, and the mail is made comparable once. */
export function companyFinder(mail: readonly string[]): (companyName: string) => boolean {
  const texts = mail.map((text) => text.replace(TOOLS, " "));
  let plain: string[] | undefined;
  let latin: string[] | undefined;
  return (companyName) => companyNames(companyName).some((name) => /[^\u0000-\u024f]/u.test(name)
    ? (plain ??= texts.map(comparable)).some((text) => text.includes(comparable(name)))
    : (latin ??= texts.map((text) => text.normalize("NFKC"))).some((text) => namesLatin(text, name)));
}

/** Whether a name in a notice can be this company: 星河 signs for 星河科技有限公司. */
export function relatedCompany(name: string, companyName: string): boolean {
  const saved = companyNames(companyName).map(comparable);
  return companyNames(name).map(comparable).some((item) => saved.some((other) => other.includes(item) || item.includes(other)));
}

/** 字节 for 字节跳动: the first two characters of a longer Chinese name, as people say it. */
export function namesCompanyInShort(texts: readonly string[], companyName: string): boolean {
  return companyNames(companyName).some((name) => {
    const short = /^\p{Script=Han}{2}(?=\p{Script=Han})/u.exec(name.replace(REGION, ""))?.[0];
    return Boolean(short) && texts.some((text) => comparable(text).includes(short!));
  });
}

export function sameCompany(left: string, right: string): boolean {
  const names = new Set(companyNames(left).map(comparable));
  return companyNames(right).some((name) => names.has(comparable(name)));
}

/** "Bolt" is not in "Boltzmann", and "relay" in a sentence is not the company Relay. */
function namesLatin(text: string, name: string): boolean {
  const words = name.split(" ").map((word) => word.replace(/[\\^$.*+?()[\]{}|/]/gu, "\\$&")).join("\\s*");
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${words}(?![\\p{L}\\p{N}])`, "giu");
  const plainWord = !name.includes(" ") && name !== name.toLowerCase() && !/\d/u.test(name);
  return [...text.matchAll(pattern)].some((match) => !plainWord || match[0] !== match[0].toLowerCase() ||
    /[@.]$/u.test(text.slice(0, match.index)) || /^\.[a-z]{2}/u.test(text.slice(match.index + match[0].length)));
}

const ROLE_END = /(?:岗位|职位|岗)$/u;

/** Of the roles of one company, those the mail names; "Senior Engineer" does not also name "Engineer". */
export function rolesNamed(texts: readonly string[], roles: readonly string[]): boolean[] {
  const mail = texts.map(comparable).join("\n");
  const names = roles.map((role) => {
    const full = comparable(role.normalize("NFKC").replace(/\([^)]*\)/gu, "")).replace(ROLE_END, "");
    const short = full.replace(/(?:工程师|专员|研究员|顾问)$/u, "");
    return full && mail.includes(full) ? full : [...short].length >= SHORTEST && mail.includes(short) ? short : "";
  });
  return names.map((name) => Boolean(name) && !names.some((other) => other !== name && other.includes(name)));
}
