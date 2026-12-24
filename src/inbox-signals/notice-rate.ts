/** Pay by the day or the hour, as internships and part-time jobs state it. */
export interface PayRate {
  salary: number; salaryPeriod: "day" | "hour";
  /** What the same words add to it: "200 元/天（含餐补 20 元/天）". */
  extra?: string;
}

/** Money for something else than the work, also when it is paid by the day. */
const NOT_PAY = new RegExp([
  "补贴|津贴|补助|补偿|赔|房补|餐补|饭补|车补|交通|通讯|住宿|食宿|伙食|餐费|打车|高温|加班|值班|扣|罚|违约|押金|房租|租金|报销|出差|差旅",
  "奖(?!学)|体检(?!中心|师)|培训(?!师|讲师|老师|专员|机构|生)|保险(?!公司|顾问|销售)|(?<!课时|课|劳务|讲课|授课|服务|稿|咨询)费",
  "\\b(?:allowance|stipend for (?:meals|housing)|meals?|lunch|per diem|commut\\w*|overtime|reimburs\\w*|parking|travel|transport\\w*|housing|rent|insurance|training|bonus|fines?|penalt\\w*)\\b",
].join("|"), "iu");
/** Leads over from the pay to something that is in it or comes on top. */
const EXTRA = /\d.*?(\s*[(（]?\s*(?:其中)?(?:含|包含|包括|另有|外加|\b(?:with|including|plus|and)\b)[^\d，,]{0,8})$/iu;
/** A clause that speaks of pay itself needs no look at the one before. */
const PAY = /薪|工资|\b(?:pay|salary|wage)\b/iu;
const AFTER = /(?<![\d.])(\d+(?:\.\d+)?)\s?(?:元|港元|美元|RMB|CNY|HKD|USD)?\s?(?:(?:\/|／|[每一])\s?(?:人\s?\/\s?)?(天|日|小时|时|day(?![a-z])|h(?:ou)?r?(?![a-z]))|\s(?:per|an?)\s(day|hour)(?![a-z]))/iu;
const BEFORE = /(日薪|时薪|\b(?:daily|hourly) (?:pay|rate|salary|wage)\b)\s*(?:[:：为是]|is|of)?\s*(?:税前|税后|约)?\s*(?:人民币|[¥￥$]|HK\$|US\$)?\s?(\d+(?:\.\d+)?)(?![\d.])/iu;
/** "每天 20 元" may be for lunch; beside a word for pay it is the pay. */
const EVERY = /(?:薪资|薪酬|工资|实习)[^\d]{0,8}每(天|日|小时)\s*(?:人民币|[¥￥])?\s?(\d+(?:\.\d+)?)\s?元/u;
const RANGE = /\d\s*元?\s*[-~～—–到至]\s*[¥￥$]?\s*\d/u;

/** `before`: the clause in front of this one, which may say what the figure is for. */
export function payRate(clause: string, before: string): PayRate | "range" | undefined {
  const other = NOT_PAY.exec(clause);
  if (other) {
    const link = EXTRA.exec(clause.slice(0, other.index))?.[1];
    if (link === undefined) return undefined;
    const end = other.index - link.length;
    const rate = payRate(clause.slice(0, end), before);
    return typeof rate === "object" ? { ...rate, extra: clause.slice(end) } : rate;
  }
  if (!PAY.test(clause) && NOT_PAY.test(before) && !/\d/u.test(before)) return undefined;
  const named = BEFORE.exec(clause) ?? EVERY.exec(clause);
  const trailing = named ? null : AFTER.exec(clause);
  if (!named && !trailing) return undefined;
  if (RANGE.test(clause)) return "range";
  const [word, amount] = named ? [named[1]!, Number(named[2])] : [trailing![2] ?? trailing![3]!, Number(trailing![1])];
  const salaryPeriod = /时|^h|hour/iu.test(word) ? "hour" : "day";
  const [least, most] = salaryPeriod === "hour" ? [8, 2_000] : [30, 5_000];
  return amount >= least && amount <= most ? { salary: amount, salaryPeriod } : undefined;
}
