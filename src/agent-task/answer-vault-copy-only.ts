/**
 * Answers the user may keep to copy from, and nobody else gets: the assistant neither proposes
 * nor reads them, so they reach no model and no form.
 */
const ASKED = /籍贯|生源地|户口|户籍|政治面貌|政治身份|年龄|周岁|紧急联系(?:人|电话|方式)|\bage\b|how old|home ?town|native place|place of origin|household registration|hukou|political (?:status|affiliation)|emergency contact/iu;

/** The same facts stated inside a longer answer. "目标用户年龄为 20 岁" is about somebody else. */
const STATED = new RegExp([
  "(?:^|[\\s，,。.；;（(|/]|我的?|本人的?|现|目前)(?:籍贯|生源地|户口(?:所在地)?|户籍(?:所在地)?|政治面貌|年龄|紧急联系(?:人|电话))\\s*(?:[:：=]|是|为|在)",
  "(?:今年|现年)\\s*\\d{2}\\s*(?:周)?岁", "(?:我|本人)(?:是|为)(?:一[名位个])?(?:中共|预备)党?党员",
  "\\bi(?: am|'m) \\d{2} years old\\b", "\\bmy (?:age|hometown|emergency contact)\\b",
].join("|"), "iu");

export const COPY_ONLY_REFUSED =
  "籍贯、户口所在地、政治面貌、年龄和紧急联系人只能由你自己在「常用回答」页填写，只供你自己复制，助手不代为保存，也不会拿去填表";

export function isCopyOnlyAnswer(input: { question: string; answer: string }): boolean {
  return ASKED.test(input.question.normalize("NFKC")) || STATED.test(input.answer.normalize("NFKC"));
}
