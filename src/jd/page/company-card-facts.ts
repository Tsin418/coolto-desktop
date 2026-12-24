/** A copied job page often puts the funding stage and the headcount under the employer's name. */
const STAGE = /^(?:已上市|上市公司|未上市|未融资|无需融资|不需要融资|已融资|天使轮|种子轮|pre-?[a-h]\+?轮?|[a-h]\+?轮(?:及以上)?|战略投资|不需融资)$/iu;
const SIZE = /^(?:(?:公司)?(?:规模|人数)\s*[:：]?\s*)?(?:少于\s*\d+|\d+\s*[-–~]\s*\d+|\d+\s*以[上下])\s*人(?:以[上下])?$|^\d+\s*人以[上下]$/u;
const TRADE = /^(?:移动)?(?:互联网|电子商务|电商|计算机软件|计算机服务|企业服务|人工智能|游戏|金融|在线教育|教育培训|医疗健康|智能硬件|数据服务|信息安全|广告营销|物联网|汽车|新能源|半导体|通信|物流|文化传媒|民营|国企|外企|外资|合资|事业单位|股份制企业)(?:公司|企业)?(?:[/、,·&和与].*)?$/u;
const EMPLOYER_END = /(?:科技|网络|软件|智能|传媒|银行|证券|集团|公司)$/u;
/** Labels and benefits of a posting can stand above a headcount too. */
const NOT_EMPLOYER = /[:：]|规模|人数|福利|待遇|五险|一金|保险|公积金|年假|带薪|双休|弹性|扁平|团队|加班|补贴|津贴|培训|晋升|期权|氛围|年终|奖金|体检|下午茶/u;
const PARTS = /\s*[/／|｜·]\s*|\s{2,}/u;

export function isCompanyFact(line: string): boolean {
  const parts = line.trim().split(PARTS).filter(Boolean);
  return parts.length > 0 && parts.some((part) => STAGE.test(part) || SIZE.test(part))
    && parts.every((part) => STAGE.test(part) || SIZE.test(part) || TRADE.test(part));
}

/** The one name the page sets above such facts; none when it shows several employers. */
export function companyBesideFacts(lines: readonly string[], isName: (value: string) => boolean): string | undefined {
  const name = (line: string | undefined): line is string => Boolean(line) && !TRADE.test(line!) && !NOT_EMPLOYER.test(line!) && isName(line!);
  const found = new Set<string>();
  lines.forEach((line, index) => {
    const parts = line.trim().split(PARTS).filter(Boolean);
    // "某某科技 / 已上市 / 1000-9999人", all on one line.
    if (parts.length > 1 && isCompanyFact(parts.slice(1).join(" / ")) && name(parts[0])) found.add(parts[0]);
    else if (isCompanyFact(line) && !isCompanyFact(lines[index - 1] ?? "")) {
      const above = [lines[index - 1], lines[index - 2]].filter(name);
      const one = above.find((item) => EMPLOYER_END.test(item)) ?? above[0];
      if (one) found.add(one);
    }
  });
  return found.size === 1 ? [...found][0] : undefined;
}
