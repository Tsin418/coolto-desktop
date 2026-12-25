/** Lines of a page that stand where a name or a city could, and are neither. */
const NOT_EMPLOYER = [
  // Dates and campaign tags.
  /\d{4}\s*[-./年]\s*\d{1,2}|^(?:发布|更新)(?:于|时间|日期)?/u,
  /^应届(?:生)?(?:[-—].*)?$|[-—–:：]$/u,
  // A label copied together with its value.
  /^(?:(?:公司|单位|企业)(?:性质|规模|行业|类型|网址|地址)|所属行业|涉及领域|所在地址)/u,
  // The sign-in entry of a menu, a major asked for, and a recruiter who is no employer.
  /^(?:登录|注册)(?:\s*[/|｜]\s*(?:登录|注册))?$|(?:科学与(?:技术|工程)|专业)$|猎头/u,
  /^我要(?:招人|找工作|求职)/u,
  // Terms run together on one line: "北京正式…".
  /^\p{Script=Han}{2,3}(?:正式|社招|校招|全职)(?=\p{Script=Han}{2})/u,
  // Menu words, names of sections and regions.
  /^(?:home ?page|home|career menu|privacy notice|招贤纳士|人才招聘|加入我们)$/iu,
  /^(?:europe|emea|apac|latam|asia(?: pacific)?|north america|africa|global|worldwide|anywhere|remote)$/iu,
  // A language switch, "+2 more" places, and a field label or department: "研发 - 后端".
  /^(?:english|deutsch|中文|locations?)$|\+\s?\d+ more/iu,
  /^(?:研发|技术|产品|运营|市场|销售|设计|职能|支持)\s+[-–—]\s/u,
  // Public job platforms.
  /^(?:iguopin|国聘|国家大学生就业服务平台|usajobs)$|^various\s/iu,
];
const NOT_PLACE = /^(?:工作(?:地点|城市|年限|经验|地址)|地点|城市|remote (?:type|work|status)|locations?(?: type)?)[:：]?$|^(?:many|multiple|various)\b.*\b(?:vacanc|location)/iu;

export function isNoEmployer(value: string): boolean {
  return NOT_EMPLOYER.some((pattern) => pattern.test(value.trim()));
}

export function isNoPlace(value: string): boolean {
  return NOT_PLACE.test(value.trim());
}

/** "潮野航天2030届春季" of a campus campaign is the company "潮野航天". */
export function withoutCampaign(value: string): string {
  return value.replace(/\s*(?:20)?\d{2}\s*届(?:春季|秋季|暑期|校园|社会)*$/u, "");
}

/** The name of a part of a career site, as its page titles carry it. */
export function isSiteSection(value: string): boolean {
  return /^(?:current openings|open positions|job openings|careers|jobs)$/iu.test(value.trim()) || / careers$/iu.test(value.trim());
}
