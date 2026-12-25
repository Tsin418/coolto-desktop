/** Lines of a page that stand where a name or a city could, and are neither. */
const NOT_EMPLOYER = [
  // Dates and campaign tags.
  /\d{4}\s*[-./年]\s*\d{1,2}|^(?:发布|更新)(?:于|时间|日期)?/u,
  /^应届(?:生)?(?:[-—].*)?$|[-—–:：]$/u,
  // A label copied together with its value.
  /^(?:公司|单位|企业)(?:性质|规模|行业|类型|网址|地址)/u,
  // Menu words, names of sections and regions.
  /^(?:home ?page|home|career menu|privacy notice|招贤纳士|人才招聘|加入我们)$/iu,
  /^(?:europe|emea|apac|latam|asia(?: pacific)?|north america|africa|global|worldwide|anywhere|remote)$/iu,
  // A language switch, "+2 more" places, and a field label or department: "研发 - 后端".
  /^(?:english|deutsch|中文|locations?)$|\+\s?\d+ more/iu,
  /^(?:研发|技术|产品|运营|市场|销售|设计|职能|支持)\s+[-–—]\s/u,
  // Public job platforms.
  /^(?:iguopin|国聘|国家大学生就业服务平台)$/iu,
];
const NOT_PLACE = /^(?:工作(?:地点|城市|年限|经验|地址)|地点|城市|remote (?:type|work|status)|locations?(?: type)?)[:：]?$/iu;

export function isNoEmployer(value: string): boolean {
  return NOT_EMPLOYER.some((pattern) => pattern.test(value.trim()));
}

export function isNoPlace(value: string): boolean {
  return NOT_PLACE.test(value.trim());
}
