/**
 * Words that job names use for one thing. Keyword and job are both brought to one of them before
 * they are compared, so "服务端" answers "后端" and "Developer" answers "engineer".
 */
const SAME: ReadonlyArray<readonly [others: RegExp, one: string]> = [
  [/\b(front|back)[\s-]end\b/gu, "$1end"],
  [/\bfull-?stack\b/gu, "full stack"],
  [/\be-commerce\b/gu, "ecommerce"],
  [/服务器端|服务端|服务器(?=开发|工程|研发)|后台(?=开发|工程|研发|服务)/gu, "后端"],
  [/\bserver(?:[\s-]side)?(?= (?:software )?(?:engineer|developer))/gu, "backend"],
  [/\bgo(?= ?(?:开发|语言|后端|工程|engineer|developer))|^go$/gu, "golang"],
  [/\b(?:developer|programmer)(?=s?\b)/gu, "engineer"],
  [/\bdata (?:analytics|analysis)\b/gu, "data analyst"],
  [/\b(?:finance analyst|financial analysis)\b/gu, "financial analyst"],
  [/\bquant\b/gu, "quantitative"],
  [/\bquantitative researcher\b/gu, "quantitative research"],
  [/\binternship(?=s?\b)/gu, "intern"],
  [/\bquality assurance\b/gu, "qa"],
  [/产品策划/gu, "产品经理"],
  [/风险管理|风险控制/gu, "风控"],
];

export function oneWord(text: string): string {
  return SAME.reduce((result, [others, one]) => result.replace(others, one), text);
}

/** What a name of a job says without using the word: Java development in China is backend work. */
export function unsaidInTitle(title: string): string {
  return /java ?(?:开发|工程师)/u.test(title) ? " 后端" : "";
}

/** "产品实习" asks for work on a product as its manager or operator, not for engineering a product. */
const PRODUCT_ROLE = /^产品(?:经理|助理)?(?: ?(?:实习生?|校招|应届生?))?$|^product manager(?: intern)?$/u;
const ANOTHER_JOB = /(?:机械|电子|硬件|结构)产品|产品(?:研发|工程|结构|工艺|测试|安全|认证|设计(?!师?经理))/u;

export function anotherKindOfProductJob(keyword: string, title: string): boolean {
  return PRODUCT_ROLE.test(keyword) && ANOTHER_JOB.test(title) && !/产品经理/u.test(title);
}
