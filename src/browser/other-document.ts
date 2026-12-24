import { plainWords } from "./plain-words.js";

/** Papers that only the user hands over, and that a resume is no answer to. */
const OTHER_DOCUMENT = /身份证|证件|护照|户口|驾驶?证|银行卡|(?:工资|薪资|收入|银行|社保|公积金)[^，。]{0,4}(?:流水|单|条|证明|记录)|体检|离职证明|无犯罪|人脸|\b(?:passport|id card|identity (?:card|document)|driver'?s? licen[cs]e|bank (?:card|statement)|pay ?slips?|payroll|medical report)\b/iu;

/** `label`: what the page calls a file field. */
export function asksForOtherDocument(label: string): boolean {
  const name = plainWords(label);
  return OTHER_DOCUMENT.test(name) && !/简历|履历|resume|\bcv\b/iu.test(name);
}
