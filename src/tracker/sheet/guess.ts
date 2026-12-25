/** What a column holds, told from its cells, where no heading says it. */
import { findCity } from "../../job-search/cities.js";
import type { SheetColumn, SheetField } from "./columns.js";
import { parseSheetMoment } from "./dates.js";
import { sheetMethod, sheetStatus } from "./words.js";

const ROLE = /工程师|经理|实习|开发|运营|设计|产品|专员|分析|算法|测试|顾问|助理|管培|架构师|岗|engineer|manager|intern|developer|analyst|designer/iu;
const COMPANY = /公司|集团|科技|银行|证券|网络|信息|有限|研究院|inc\.?$|ltd\.?$|llc|corp/iu;
const PAY = /\d\s?(?:[kKwW](?![a-z])|万|千)|\d+\s?薪|面议|\d{4,}\s?元|\/\s?(?:月|天|年)|\bper (?:month|year|annum)\b/u;

/** A date under one of these headings is not the day of applying. */
const OTHER_DAY = /面|截止|反馈|结果|更新|回复|答复|入职|发布|deadline|due|updat|post|reply|start|offer/iu;
const OTHER_PAY = /期望|意向|目前|当前|现在|现有|expect|desired|current/iu;
const ROW_NUMBERS = /^(序号|编号|no\.?|#|id|index)?$/iu;

/**
 * Fills the columns that are still empty. `headings`: the table named some columns itself, so a
 * company or a role is taken only from cells that plainly say one.
 */
export function guessColumns(
  rows: readonly (readonly string[])[], columns: readonly SheetColumn[], now: Date, headings?: readonly string[],
): SheetColumn[] {
  const sample = rows.slice(0, 50);
  const result = [...columns];
  const filled = result.map((_, at) => sample.map((row) => row[at]!.trim()).filter(Boolean));
  const share = (at: number, test: (value: string) => boolean) =>
    filled[at]!.length ? filled[at]!.filter(test).length / filled[at]!.length : 0;
  const take = (field: SheetField, test: (value: string) => boolean, least = 0.6, not?: RegExp) => {
    if (result.includes(field)) return;
    let best = -1;
    let score = least;
    result.forEach((column, at) => {
      if (!column && !not?.test(headings?.[at] ?? "") && share(at, test) >= score && (best < 0 || share(at, test) > score)) { best = at; score = share(at, test); }
    });
    if (best >= 0) result[best] = field;
  };
  const moment = (value: string) => parseSheetMoment(value, now);
  take("link", (value) => /^(https?:\/\/|www\.)\S+$/iu.test(value));
  take("interviewAt", (value) => Boolean(moment(value)?.time));
  take("appliedAt", (value) => Boolean(moment(value)), 0.6, OTHER_DAY);
  if (!columns.includes("interviewAt") && result.includes("interviewAt") && !result.includes("appliedAt")) {
    const at = result.indexOf("interviewAt");
    if (share(at, (value) => (moment(value)?.time?.hour ?? 0) === 0) > 0.5) result[at] = "appliedAt";
  }
  take("status", (value) => value.length <= 24 && Boolean(sheetStatus(value)) && !ROLE.test(value));
  take("channel", (value) => value.length <= 12 && Boolean(sheetMethod(value)));
  take("salary", (value) => value.length <= 40 && PAY.test(value), 0.6, OTHER_PAY);
  take("location", (value) => value.length <= 12 && Boolean(findCity(value)));
  take("role", (value) => ROLE.test(value), 0.5);
  take("company", (value) => COMPANY.test(value), 0.5);
  if (!headings) {
    // Most people write the company first and the role after it.
    const words = () => result.findIndex((column, at) => !column && filled[at]!.length > 0 &&
      share(at, (value) => value.length <= 40 && !/^[\d\s\p{P}\p{S}]+$/u.test(value)) >= 0.6);
    for (const field of ["company", "role"] as const) {
      if (!result.includes(field) && words() >= 0) result[words()] = field;
    }
  }
  // What is left is kept with the notes, so that nothing typed is lost. Row numbers say nothing.
  result.forEach((column, at) => {
    const numbered = ROW_NUMBERS.test(headings?.[at]?.trim() ?? "") && share(at, (value) => /^\d{1,4}$/u.test(value)) >= 0.6;
    if (!column && filled[at]!.length && !numbered) result[at] = "note";
  });
  return result;
}
