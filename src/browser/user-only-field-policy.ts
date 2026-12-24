import { remarkAsksPersonal } from "./field-remark.js";
import { answersTellPersonal, asksAboutId, asksAboutOthers, asksMorePersonal, isFemale, isMale } from "./personal-question-words.js";
import { plainWords } from "./plain-words.js";
import { asksForSignature, isUserOnlyButton, isUserOnlyStatement } from "./user-only-statement.js";
import {
  matchesPersonalHistoryField,
  matchesSensitiveIdentityField,
} from "../agent-task/sensitive-field-patterns.js";

/** What the page says about one field. All of it is untrusted, so it can only ever refuse a write. */
export interface PageFieldDescriptor {
  /** Label, aria-label, placeholder, title, name, id: anything that names this field. */
  names: string[];
  /** Caption of the nearest fieldset or radio group. */
  group: string;
  autocomplete: string;
  /** Labels of the other choices of the same question. */
  choices: string[];
  password: boolean;
  /** What a choice or a plain element says, with its question; empty for text fields. */
  statement?: string;
  /** The words of a button. */
  caption?: string;
  /** Help and hints around the field, and the heading of its block. */
  remark?: string;
  heading?: string;
  /** What the whole page says about sending without a further press. */
  notices?: string;
}

const USER_ONLY_AUTOCOMPLETE = /(?:^|\s)(?:bday(?:-day|-month|-year)?|sex|one-time-code|(?:current|new)-password|cc-[a-z-]+)(?=\s|$)/iu;
/** The names a developer gives such fields, mostly the first letters of the words: "sfzh" is 身份证号. */
const NAMED_IN_CODE = /^(?:(?:user|txt|input|cand(?:idate)?)[_-]?)?(?:sfz(?:h|hm|hao)?|shenfenzheng\w*|zjh(?:m)?|id_?card(?:_?(?:no|num|number))?|bank_?(?:card|account)\w*|yhk(?:h|hm)?|yhzh|csrq|csny|chushengriqi|xingbie|minzu|hyzk|hunyin\w*|zzmm|zhengzhimianmao)$/iu;
/** "certNo" may as well be the number of a language certificate, so it counts only where the page says nothing else. */
const MAYBE_IN_CODE = /^cert(?:ificate)?_?(?:no|num|number)$/iu;
const JUST_ASKS = /^(?:请?(?:填写|输入|选择).{0,4}|[\x21-\x7e]*)$/u;
const AS_A_SUBJECT = "(?!.{0,6}(?:产品|项目|经验|平台|系统|技术|业务|改造))";
const CREDENTIAL = new RegExp(`password|passcode|密码(?!学)${AS_A_SUBJECT}|口令|\\botp\\b|one.?time (?:pass)?code|verification code|captcha|验证码${AS_A_SUBJECT}|安全码|密保` +
  "|(?:\\b(?:api[ _-]?key|(?:access|auth|bearer|session)[ _-]?token|secret(?:[ _-]?key)?|private key|cookies?)|密钥|私钥|助记词)\\s*(?:[(（].*)?$", "iu");
/**
 * Age and the other questions of a diversity survey. Only form fields are judged by these: an age
 * the user saved in "common answers" may still be kept there for copying.
 */
const SURVEY_QUESTION = /^age\b|\bage (?:group|range|bracket)\b|\b(?:your|current|candidate) age\b|how old are you|years of age|\byears old\b|年龄|周岁|transgender|\blgbt|neurodiver|do you (?:self )?identify\b|communit(?:y|ies) do you (?:belong|identify)/iu;
/** Answers that only a diversity survey offers; the question above them may say nothing of it. */
const SURVEY_ANSWER = /^(?:(?:a )?person with (?:a )?disabilit(?:y|ies)|neurodivergent|veteran|transgender|non-?binary|残疾人|退役军人)$/iu;

/**
 * Date of birth, identity numbers, gender, ethnicity, disability, salary history, one-time codes,
 * declarations and signatures are the user's to enter. The host decides this, whatever the model or the page says.
 */
export function isUserOnlyField(field: PageFieldDescriptor): boolean {
  if (field.password || USER_ONLY_AUTOCOMPLETE.test(field.autocomplete)) return true;
  if (field.statement ? isUserOnlyStatement(field.statement) : field.names.some(asksForSignature)) return true;
  if (field.caption && isUserOnlyButton(field.caption)) return true;
  if (field.names.some((name) => isUserOnlyFieldText(name) || isGenderChoice(name) || NAMED_IN_CODE.test(name.trim()))) return true;
  if (field.names.some((name) => MAYBE_IN_CODE.test(name.trim())) && field.names.every((name) => JUST_ASKS.test(name.trim()))) return true;
  // "身份信息" captions the block that also holds the name and phone number.
  if (isUserOnlyFieldText(field.group.replace(/身份信息/gu, " "))) return true;
  if (remarkAsksPersonal(field.remark ?? "")) return true;
  if ([field.heading ?? "", field.group].some((heading) => isAboutOthers(heading, field.names))) return true;
  const choices = field.choices.map(plainWords);
  if (choices.some((choice) => SURVEY_ANSWER.test(choice)) || answersTellPersonal(choices)) return true;
  return choices.some(isMale) && choices.some(isFemale);
}

export function isUserOnlyFieldText(text: string): boolean {
  const words = readableWords(text);
  return matchesSensitiveIdentityField(words) || matchesPersonalHistoryField(words) ||
    CREDENTIAL.test(words) || SURVEY_QUESTION.test(words) || asksMorePersonal(words);
}

/** Whether a field stands in the block of an emergency contact, a relative or a referee, or is part of an identity card. */
export function isAboutOthers(heading: string, names: readonly string[]): boolean {
  const title = plainWords(heading);
  const name = names.map(readableWords).join(" ");
  return !!title && (asksAboutOthers(title, name) || asksAboutId(title, name));
}

function isGenderChoice(text: string): boolean {
  return isMale(plainWords(text)) || isFemale(plainWords(text));
}

/** "姓名（与身份证一致）" asks for the name and not for the card. */
const SAME_AS_ON_IT = new RegExp([
  "(?:请)?(?:务必|需|须)?(?:与|同|和|按照?|依照)[^，。；,;()（）]{0,8}(?:身份证|证件|护照)[^，。；,;()（）]{0,10}(?:一致|相同|相符|填写)", "(?:身份证|证件|护照)上的?(?:真实)?(?:姓名|名字)",
  "\\b(?:exactly )?as (?:it )?(?:appears|shown|written|stated)? ?(?:on|in) (?:your |the )?(?:\\w+ )?(?:passport|id|identity card)\\b",
  "\\bmatch(?:es|ing)? (?:your |the )?(?:\\w+ )?(?:passport|id)\\b",
].join("|"), "giu");

/** Splits identifiers into words and removes ordinary words that merely contain a listed term. */
function readableWords(text: string): string {
  return plainWords(text)
    .replace(/(\p{Ll}|\d)(\p{Lu})/gu, "$1 $2")
    .replace(/[_\-./[\]:]+/gu, " ")
    .replace(/\s+/gu, " ").replace(SAME_AS_ON_IT, " ")
    .replace(/(?<=[a-z])(?:race|eeo)/giu, "")
    .replace(/\bdisabl(?:e|es|ing)\b/giu, "")
    .replace(/(?:民族|宗教)(?=大学|学)/gu, "");
}
