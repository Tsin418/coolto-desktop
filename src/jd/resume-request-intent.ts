/**
 * Reads whether one user message asks for a resume, declines one, or says nothing about it.
 * Clauses are judged in order and the last explicit one wins, so "不用生成通用简历，请生成针对性
 * 简历" is a request while "生成简历的事以后再说" is not.
 */
const CLAUSE_BREAK = /[，。；！？,;!?\n\r]|而是|但是|不过|然后/u;

/** "能不能 / 要不要 / 可不可以" ask for something; their 不 is not a refusal. */
const ASKING_FORMS = /([能要会是想该用行好])不\1|可不可以|需不需要|要不/gu;

const NEGATION = "(?:不|别|勿|甭|无需|无须|毋需|没有?(?=让|叫|要|想|打算|说)|取消|停止|跳过|拒绝)";
const FILLER = "(?:用|要求|要|需要|需|必|想|打算|可以|能|着急|急着|急|马上|现在|立刻|立即|帮我|给我|" +
  "替我|为我|再|先|去|直接|自动|继续|你|您|就|是|让|叫|说|也|另外|单独|顺便)";
const TARGET = "(?:(?:为|给|替|针对|根据|基于|按)[^简]{1,20}?)?";
const NEGATED_PREFIX = `${NEGATION}${FILLER}{0,8}${TARGET}${FILLER}{0,3}`;
const VERB = "(?:生成|制作|做|写|准备)";

const DECLINED = [
  new RegExp(`${NEGATED_PREFIX}(?:${VERB}(.{0,10}))?简历`, "u"),
  new RegExp(`简历.{0,6}?${NEGATED_PREFIX}${VERB}?[了吧啦呢先]*\\s*$`, "u"),
  /简历.{0,8}(?:以后|之后|晚点|稍后|回头|改天|下次)再说/u,
];
const ONLY_SAVE = /(?<![不别])只保存.{0,12}(?:JD|岗位)/iu;
/** "不要写太长的简历" limits a resume the user does want. */
const STYLE_LIMIT = /太|过|超/u;
/** "上次生成的简历" names an existing resume. */
const EXISTING_RESUME = new RegExp(`${VERB}(?:好|过|完|出来)?的简历`, "gu");
const REQUESTED = new RegExp(`${VERB}.{0,10}简历|简历.{0,10}(?:生成|制作|开始)`, "u");

const ENGLISH_VERB = "(?:creat|mak|writ|generat|prepar|build|draft|tailor|produc)(?:e|es|ing)?";
const ENGLISH_REQUESTED = new RegExp(`\\b${ENGLISH_VERB}\\b.{0,60}\\b(?:resume|cv)\\b`, "iu");
const ENGLISH_DECLINED = new RegExp(
  "\\b(?:not|don['’]t|no need to|without|never|stop|skip|cancel)\\b.{0,30}\\b(?:resume|cv)\\b" +
  "|\\bonly (?:save|add)\\b.{0,30}\\b(?:jd|job|role)\\b", "iu");

export function resumeRequestIntent(text: string): "requested" | "declined" | undefined {
  let intent: "requested" | "declined" | undefined;
  for (const raw of text.split(CLAUSE_BREAK)) {
    if (ENGLISH_DECLINED.test(raw)) { intent = "declined"; continue; }
    if (ENGLISH_REQUESTED.test(raw)) { intent = "requested"; continue; }
    const clause = raw.replace(ASKING_FORMS, "").replace(EXISTING_RESUME, "");
    const declined = DECLINED.map((pattern) => pattern.exec(clause)).find(Boolean);
    if (declined) {
      if (!STYLE_LIMIT.test(declined[1] ?? "")) intent = "declined";
    } else if (REQUESTED.test(clause)) {
      intent = "requested";
    } else if (ONLY_SAVE.test(clause)) {
      intent = "declined";
    }
  }
  return intent;
}
