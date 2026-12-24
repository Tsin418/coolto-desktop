/**
 * Words that job names use for one thing. Keyword and job are both brought to one of them before
 * they are compared, so "服务端" answers "后端" and "Developer" answers "engineer".
 */
const SAME: ReadonlyArray<readonly [others: RegExp, one: string]> = [
  [/\b(front|back)[\s-]end\b/gu, "$1end"],
  [/\bfull-?stack\b/gu, "full stack"],
  [/\be-commerce\b/gu, "ecommerce"],
  [/服务器端|服务端|服务器(?=开发|工程|研发)|后台(?=开发|工程|研发|服务)/gu, "后端"],
  [/(?<!\b(?:sql|windows|linux) )\bserver(?:[\s-]side)?(?= (?:software )?(?:engineer|developer))/gu, "backend"],
  [/\bgo(?= ?(?:开发|语言|后端|工程|engineer|developer))|^go$/gu, "golang"],
  // A business developer sells, and developer relations is not writing the software.
  [/(?<!\b(?:business|estate|property|market|land) )\b(?:developer|programmer)(?!s? (?:relations|advocate))(?=s?\b)/gu, "engineer"],
  [/\boperation\b/gu, "operations"],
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

/**
 * What a name of a job says without using the word: many name the language or the tool only.
 * The names are read in lower case, after `oneWord`.
 */
const UNSAID: ReadonlyArray<readonly [name: RegExp, means: string]> = [
  [/(?<![a-z])(?:java|golang|go|python|php|ruby|node(?:\.?js)?) ?(?:(?:backend )?engineer|开发|语言开发|工程师)/u,
    "backend engineer 后端开发工程师"],
  [/(?<![a-z])(?:react(?:\.?js)?|vue(?:\.?js)?|angular|web|ui) engineer|(?<![a-z])(?:web|h5|react|vue|ui|小程序) ?开发|web ?前端/u,
    "frontend engineer 前端开发工程师"],
  [/(?<![a-z])bi ?(?:analyst|分析)|business intelligence|商业智能/u, "data analyst 数据分析师"],
  [/(?<![a-z])sdet(?![a-z])/u, "qa test engineer 测试工程师"],
  [/product owner|产品负责人/u, "product manager 产品经理"],
];

export function unsaidInTitle(title: string): string {
  return UNSAID.map(([name, means]) => name.test(title) ? ` ${means}` : "").join("");
}

/** "产品实习" asks for work on a product as its manager or operator, not for engineering a product. */
const PRODUCT_ROLE = /^产品(?:经理|助理)?(?: ?(?:实习生?|校招|应届生?))?$|^product manager(?: intern)?$/u;
const ANOTHER_JOB = /(?:机械|电子|硬件|结构)产品|产品(?:研发|工程|结构|工艺|测试|安全|认证|设计(?!师?经理))/u;

export function anotherKindOfProductJob(keyword: string, title: string): boolean {
  return PRODUCT_ROLE.test(keyword) && ANOTHER_JOB.test(title) && !/产品经理/u.test(title);
}
