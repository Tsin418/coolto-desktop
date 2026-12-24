/** Pay by the day or the hour, as internships and part-time jobs state it. */
export interface PayRate { salary: number; salaryPeriod: "day" | "hour" }

/** Money for something else than the work, also when it is paid by the day. */
const NOT_PAY = /补贴|津贴|补助|房补|餐补|饭补|车补|交通|通讯|住宿|食宿|伙食|餐费|打车|高温|加班|扣|罚|\b(?:allowance|stipend for (?:meals|housing)|meals?|lunch|per diem|commut\w*|overtime)\b/iu;
const AFTER = /(?<![\d.])(\d+(?:\.\d+)?)\s?(?:元|港元|美元|RMB|CNY|HKD|USD)?\s?(?:(?:\/|／|每)\s?(?:人\s?\/\s?)?(天|日|小时|时|day(?![a-z])|h(?:ou)?r?(?![a-z]))|\s(?:per|an?)\s(day|hour)(?![a-z]))/iu;
const BEFORE = /(日薪|时薪|\b(?:daily|hourly) (?:pay|rate|salary|wage)\b)\s*(?:[:：为是]|is|of)?\s*(?:税前|税后|约)?\s*(?:人民币|[¥￥$]|HK\$|US\$)?\s?(\d+(?:\.\d+)?)(?![\d.])/iu;
/** "每天 20 元" may be for lunch; beside a word for pay it is the pay. */
const EVERY = /(?:薪资|薪酬|工资|实习)[^\d]{0,8}每(天|日|小时)\s*(?:人民币|[¥￥])?\s?(\d+(?:\.\d+)?)\s?元/u;
const RANGE = /\d\s*元?\s*[-~～—–到至]\s*[¥￥$]?\s*\d/u;

/** `before`: the clause in front of this one, which may say what the figure is for. */
export function payRate(clause: string, before: string): PayRate | "range" | undefined {
  if (NOT_PAY.test(clause) || NOT_PAY.test(before) && !/\d/u.test(before)) return undefined;
  const named = BEFORE.exec(clause) ?? EVERY.exec(clause);
  const trailing = named ? null : AFTER.exec(clause);
  if (!named && !trailing) return undefined;
  if (RANGE.test(clause)) return "range";
  const [word, amount] = named ? [named[1]!, Number(named[2])] : [trailing![2] ?? trailing![3]!, Number(trailing![1])];
  const salaryPeriod = /时|^h|hour/iu.test(word) ? "hour" : "day";
  const [least, most] = salaryPeriod === "hour" ? [8, 2_000] : [30, 5_000];
  return amount >= least && amount <= most ? { salary: amount, salaryPeriod } : undefined;
}
