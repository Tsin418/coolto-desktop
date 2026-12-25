import type { ApplicationOffer, OfferCurrency } from "../tracker/offer.js";
import { plainTimeText, readMailTimes } from "./mail-times.js";
import { payRate } from "./notice-rate.js";

/** The terms an offer notice states. What it does not say clearly stays out; nothing is computed. */
export interface OfferTerms {
  salary?: number;
  /** Missing beside a salary when the notice does not say what it is paid for. */
  salaryPeriod?: ApplicationOffer["salaryPeriod"];
  currency?: OfferCurrency;
  salaryMonths?: number;
  /** The year's package as stated; never turned into a salary or worked out from one. */
  totalPackage?: number;
  bonus?: string;
  city?: string;
  startDate?: string;
}

const CURRENCIES: readonly [RegExp, OfferCurrency][] = [
  [/HK\$|HKD|港币|港幣|港元/iu, "HKD"], [/S\$|SGD|新币|新元|新加坡元/iu, "SGD"], [/US\$|USD|美元|美金/iu, "USD"],
  [/EUR|€|欧元/iu, "EUR"], [/GBP|£|英镑/iu, "GBP"], [/JPY|日元|日圆/iu, "JPY"],
  [/RMB|CNY|CN¥|人民币|¥|元/iu, "CNY"], [/\$/u, "USD"],
];

const MARK = "(?:HK\\$|US\\$|S\\$|CN¥|[$¥€£]|HKD|USD|SGD|EUR|GBP|JPY|RMB|CNY|人民币|港币|美元)";
const AMOUNT = new RegExp(
  `(?<![A-Za-z\\d.])(${MARK})?\\s?(\\d+(?:\\.\\d+)?)\\s?(万|[kKwW](?![A-Za-z])|千)?\\s?` +
  `(${MARK}|元|港元|日元)?`, "giu",
);
/** A figure like this counts something else: months, days, people, a year, an hour's pay. */
const NOT_MONEY = /^\s*(?:个月|薪|个|人|年(?!薪)|月(?!薪)|日|天|号|点|时|%|[-~～到至:：]\s*\d|\/\s*(?:天|日|时|小时|day|hour|hr)|(?:per|an?)\s+(?:day|hour))/iu;
const TOTAL = /总包|年包|总薪酬|总收入|\btotal (?:comp(?:ensation)?|package|cash)\b|\bTC\b|\bOTE\b/iu;
const BONUS = /签字费|签约费|签约奖|入职奖|奖金|年终|绩效|补贴|津贴|房补|餐补|交通补|通讯补|补助|房贴|安家费|股票|期权|\b(?:bonus|sign(?:ing)?[- ]on|signing|allowance|relocation|equity|stock|RSUs?)\b/iu;
/** Money that is no pay of the user. */
const OTHER_MONEY = /违约|赔偿|押金|保证金|缴纳|缴存|缴费基数|公积金基数|社保基数|培训费|体检费|报销|注册资本|融资|营收|营业额|估值|市值|用户|产值|募资|学费|\b(?:deposit|penalty|fee|fund(?:ing|ed)?|revenue|valuation|raised)\b/iu;
const BY_MONTH = /月薪|月工资|月基本|每月|税前月|\bmonthly\b|\bper month\b|\/\s*(?:月|month|mo\b)/iu;
const BY_YEAR = /年薪|年收入|每年|\bannual(?:ly)?\b|\bper (?:year|annum)\b|\/\s*(?:年|year|yr\b)|\bp\.?a\.?(?![a-z])/iu;
const PAY_WORD = /薪资|薪酬|薪水|工资|日薪|时薪|定薪|待遇|底薪|基本薪|月薪|年薪|月工资|\b(?:base(?: salary| pay)?|salary|pay|compensation|package)\b/iu;
const MONTHS_TIMES = /((?<![\d.])(?:\d+(?:\.\d+)?\s?[kKwW千万]|\d{4,}))\s?(?:元)?\s?(?:[*×]|(?<=[kKwW万千元\s])x(?=\s?\d))\s?(1[2-9](?:\.\d)?|2[0-4])(?![\d.])/u;
const MONTHS_PAY = /(?<![\d.])(1[2-9](?:\.\d)?|2[0-4])\s?薪/u;

const CITIES = [
  "北京", "上海", "广州", "深圳", "杭州", "成都", "南京", "武汉", "西安", "苏州", "天津", "重庆", "长沙", "郑州", "青岛",
  "厦门", "合肥", "济南", "大连", "宁波", "无锡", "佛山", "东莞", "珠海", "福州", "昆明", "沈阳", "哈尔滨", "长春", "石家庄",
  "南昌", "贵阳", "南宁", "太原", "兰州", "乌鲁木齐", "呼和浩特", "海口", "三亚", "常州", "嘉兴", "绍兴", "温州", "烟台",
  "香港", "澳门", "台北", "新加坡", "东京", "Beijing", "Shanghai", "Guangzhou", "Shenzhen", "Hangzhou", "Chengdu",
  "Hong Kong", "Singapore", "Tokyo", "London", "Dublin", "Berlin", "Amsterdam", "Paris", "Toronto", "Vancouver", "Sydney",
  "New York", "San Francisco", "Seattle", "Austin", "Boston", "Los Angeles", "Mountain View", "Sunnyvale",
];
const PLACE = /(?:工作(?:地点|城市|地)|办公(?:地点|地)|(?<!面试)地点|\bbase(?:\s?地)?|\b(?:work |office )?location|\bbased in)\s*[:：为是在]?\s*([^，,。；;\n]{2,30})/giu;
const START = /入职(?:日期|时间)?|报到|到岗|\bstart(?:ing)? date\b|\bstart(?:s|ing)? (?:work )?on\b|\bjoin(?:ing)? (?:date|us on|on)\b/iu;

/** `today` dates what names no year. */
export function readOfferTerms(text: string, today: string): OfferTerms {
  // "25,000" is one number; the comma must not end its clause.
  const plain = plainTimeText(text).replace(/(?<=\d),(?=\d{3}(?!\d))/gu, "")
    // "1万5" and "2万8千" are one figure; "40万5险一金" is not.
    .replace(/(\d+)万(\d)千?(?![\d.万千kKwW险薪个年月天次倍])/gu, "$1.$2万");
  const clauses = plain.split(/[。；;！!？?\n，,、]|\.\s|\s\+\s|\bplus\b|另外|外加|另(?:有|加)/iu)
    .map((item) => item.trim()).filter(Boolean);
  const terms: OfferTerms = {};
  const bonus: string[] = [];
  const salaries = new Map<number, Pick<OfferTerms, "salaryPeriod" | "currency">>();
  const totals = new Set<number>();
  const months = MONTHS_PAY.exec(plain)?.[1] ?? MONTHS_TIMES.exec(plain)?.[2];
  for (const [index, clause] of clauses.entries()) {
    if (OTHER_MONEY.test(clause)) continue;
    const rate = payRate(clause, clauses[index - 1] ?? "");
    if (rate) {
      if (rate !== "range") {
        const currency = currencyOf(clause);
        salaries.set(rate.salary, { salaryPeriod: rate.salaryPeriod, ...currency ? { currency } : {} });
        if (rate.extra) bonus.push(rate.extra.replace(/^[\s(（]+/u, "").replace(/[)）]$/u, ""));
      }
      continue;
    }
    const extra = BONUS.exec(clause);
    if (extra && /\d/u.test(clause) && !MONTHS_TIMES.test(clause)) {
      const pay = clause.slice(0, extra.index);
      // "base 180k and sign-on bonus 20k": the salary stands before, the bonus keeps its own words.
      const cut = (PAY_WORD.test(pay) || TOTAL.test(pay)) && /\d/u.test(pay) ? extra.index : 0;
      bonus.push(withoutStray(clause.slice(cut).replace(/^(?:and|及|和)\s+/iu, "")));
      if (!cut) continue;
      read(clause.slice(0, cut));
    } else read(clause);
  }
  // Two different figures are a range or two offers in one text; the user types the right one.
  if (totals.size === 1) terms.totalPackage = [...totals][0]!;
  if (salaries.size === 1) {
    const [[amount, about]] = [...salaries] as [[number, Pick<OfferTerms, "salaryPeriod" | "currency">]];
    Object.assign(terms, { salary: amount }, about);
    if (months && (terms.salaryPeriod ?? "month") === "month") {
      terms.salaryPeriod = "month";
      terms.salaryMonths = Number(months);
    }
  } else if (months) terms.salaryMonths = Number(months);
  if (totals.size === 1 && !terms.currency) {
    const currency = currencyOf(clauses.find((item) => TOTAL.test(item)) ?? "");
    if (currency) terms.currency = currency;
  }
  if (bonus.length) terms.bonus = bonus.join("；").slice(0, 500);
  const city = cityOf(plain);
  if (city) terms.city = city;
  const startDate = startDay(clauses, today);
  if (startDate) terms.startDate = startDate;
  return terms;

  function read(clause: string): void {
    // A range is no figure to save.
    if (/\d\s?[kKwW万千]?\s?(?:-|~|～|—|到|至)\s?(?:HK\$|US\$|[$¥€£])?\d+\s?[kKwW万千]/u.test(clause)) return;
    const total = TOTAL.test(clause);
    const times = MONTHS_TIMES.exec(clause);
    for (const match of clause.matchAll(AMOUNT)) {
      const [whole, before, digits, unit, after] = match;
      const rest = clause.slice(match.index + whole.length);
      if (NOT_MONEY.test(rest)) continue;
      const amount = Math.round(Number(digits) * scale(unit));
      if (amount < 3_000 || amount > 100_000_000) continue;
      const lead = clause.slice(0, match.index);
      const marked = Boolean(before || after);
      // A bare number counts only right behind the word that says what it is: no job number or phone.
      const named = (PAY_WORD.test(lead) || TOTAL.test(lead)) &&
        /(?:薪资|薪酬|薪水|工资|定薪|待遇|底薪|月薪|年薪|总包|年包|base|salary|pay|package|TC|OTE)\s*(?:[:：为是约]|税前|税后|is|of|\s|\()*$/iu.test(lead);
      const multiplied = times !== null && match.index === times.index;
      if (!marked && !unit && !named && !multiplied) continue;
      if (!marked && !named && !multiplied && !PAY_WORD.test(clause) && !total) continue;
      if (total) { totals.add(amount); return; }
      const currency = currencyOf(`${before ?? ""} ${after ?? ""}`) ?? currencyOf(clause);
      let period: "month" | "year" | undefined =
        BY_YEAR.test(clause) ? "year" : BY_MONTH.test(clause) || multiplied ? "month" : undefined;
      // In English "base 180k USD" is the yearly figure; no one is paid that much each month.
      if (!period && /\bbase\b/iu.test(clause) && currency && ["USD", "EUR", "GBP", "SGD"].includes(currency) &&
        amount >= 100_000) period = "year";
      // A figure named again without its month or year keeps what was said before.
      salaries.set(amount, { ...salaries.get(amount), ...period ? { salaryPeriod: period } : {}, ...currency ? { currency } : {} });
      return;
    }
  }
}

/** "签字费 5 万)" was cut out of "（含签字费 5 万）". */
function withoutStray(text: string): string {
  return text.includes("(") ? text : text.replaceAll(")", "");
}

function scale(unit: string | undefined): number {
  if (!unit) return 1;
  return unit === "万" || unit.toLowerCase() === "w" ? 10_000 : 1_000;
}

function currencyOf(text: string): OfferCurrency | undefined {
  return CURRENCIES.find(([pattern]) => pattern.test(text))?.[1];
}

/** One known city behind a word for the place of work; anything else stays empty. */
function cityOf(text: string): string | undefined {
  const found = new Set<string>();
  for (const [, place] of text.matchAll(PLACE)) {
    for (const city of CITIES) if (place!.toLowerCase().includes(city.toLowerCase())) found.add(city);
  }
  return found.size === 1 ? [...found][0] : undefined;
}

function startDay(clauses: readonly string[], today: string): string | undefined {
  const days = new Set(clauses.filter((item) => START.test(item)).flatMap((item) => {
    const from = item.slice(START.exec(item)!.index);
    const times = readMailTimes(from, today);
    const all = times.length ? times : readMailTimes(item, today);
    return all.flatMap((time) => !time.deadline && time.days.length === 1 ? time.days : []);
  }));
  return days.size === 1 ? [...days][0] : undefined;
}
