/** Line breaks and spacing of a mail change when it is copied; its words do not. */
function comparable(value: string): string {
  return value.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
}

/** The latest text of the user that contains the quote; a mail comes before an answer about it. */
export function textWithQuote(texts: readonly string[], quote: string): string | undefined {
  const wanted = comparable(quote);
  return wanted ? texts.findLast((text) => comparable(text).includes(wanted)) : undefined;
}

export function requireQuote(texts: readonly string[], quote: string, what: string): string {
  const source = textWithQuote(texts, quote);
  if (source === undefined) {
    throw new Error(`${what}必须逐字来自用户给出的邮件或消息；邮件里没有写的内容请留空`);
  }
  return source;
}

const LEGAL_FORM = /(?:股份)?有限(?:责任)?公司|集团|公司|,?\b(?:inc|ltd|llc|corp|co|gmbh|limited|group)\b\.?/giu;

/** Whether a mail names the company, with or without its legal form and a remark in brackets. */
export function namesCompany(texts: readonly string[], companyName: string): boolean {
  const name = comparable(companyName.replace(/[（(][^）)]*[）)]/gu, "").replace(LEGAL_FORM, "")) ||
    comparable(companyName);
  return Boolean(name) && texts.some((text) => comparable(text).includes(name));
}
