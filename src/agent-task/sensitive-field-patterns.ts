/**
 * EEO / protected-class, government-ID and criminal-history question terms.
 * Answer Vault never stores these. Text is NFKC-normalized first so full-width
 * or compatibility forms (e.g. "ＳＳＮ") cannot slip past. Recruiting-page
 * recognition keeps its own, narrower takeover list on purpose: widening it
 * (e.g. 出生日期) changes when managed apply hands a page back to the user.
 */
const SENSITIVE_IDENTITY_TERMS = [
  // EEO and protected characteristics
  "eeo", "equal employment", "gender", "sexual orientation", "race", "ethnic",
  "hispanic", "latin[oax]\\b", "religion", "disab", "veteran", "date of birth",
  "\\bdob\\b", "marital status",
  // Government identifiers
  "social security", "\\bssn\\b", "passport",
  // Criminal history (not bare "criminal": job titles such as "Criminal Justice Analyst")
  "criminal (?:record|conviction|histor|background|offen)", "convict", "felon",
  // Chinese equivalents ("证件照" is an ordinary headshot upload, so only ID numbers/types)
  "国籍", "民族", "种族", "宗教", "性别", "残疾", "残障", "退伍", "退役军人", "婚姻",
  "出生日期", "身份证", "身份信息", "证件(?:号|类型|编号)", "护照", "犯罪", "刑事处罚",
];

export const SENSITIVE_IDENTITY_FIELD = new RegExp(
  SENSITIVE_IDENTITY_TERMS.join("|"), "iu",
);

export function normalizeSensitiveText(text: string): string {
  return text.normalize("NFKC");
}

export function matchesSensitiveIdentityField(text: string): boolean {
  return SENSITIVE_IDENTITY_FIELD.test(normalizeSensitiveText(text));
}
