import { asksForSignature, isUserOnlyButton, isUserOnlyStatement } from "./user-only-statement.js";
import {
  matchesPersonalHistoryField,
  matchesSensitiveIdentityField,
  normalizeSensitiveText,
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
}

const USER_ONLY_AUTOCOMPLETE = /(?:^|\s)(?:bday(?:-day|-month|-year)?|sex|one-time-code|(?:current|new)-password|cc-[a-z-]+)(?=\s|$)/iu;
const CREDENTIAL = /password|passcode|密码|口令|\botp\b|one.?time (?:pass)?code|verification code|captcha|验证码|安全码/iu;
/** Paid out or charged by whoever holds it. */
const BANK_ACCOUNT = /银行(?:卡|账|帐)(?:号|户)|(?:储蓄|信用|工资)卡(?:号|账)|\bbank account\b|\b(?:routing|iban|sort code)\b/iu;
const MALE = /^(?:male|man|男|男性|男士)$/iu;
const FEMALE = /^(?:female|woman|女|女性|女士)$/iu;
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
  if (field.names.some((name) => isUserOnlyFieldText(name) || isGenderChoice(name))) return true;
  // "身份信息" captions the block that also holds the name and phone number.
  if (isUserOnlyFieldText(field.group.replace(/身份信息/gu, " "))) return true;
  const choices = field.choices.map((choice) => choice.trim());
  if (choices.some((choice) => SURVEY_ANSWER.test(choice))) return true;
  return choices.some((choice) => MALE.test(choice)) && choices.some((choice) => FEMALE.test(choice));
}

export function isUserOnlyFieldText(text: string): boolean {
  const words = readableWords(text);
  return matchesSensitiveIdentityField(words) || matchesPersonalHistoryField(words) ||
    CREDENTIAL.test(words) || BANK_ACCOUNT.test(words) || SURVEY_QUESTION.test(words);
}

function isGenderChoice(text: string): boolean {
  return MALE.test(text.trim()) || FEMALE.test(text.trim());
}

/** Splits identifiers into words and removes ordinary words that merely contain a listed term. */
function readableWords(text: string): string {
  return normalizeSensitiveText(text)
    .replace(/(\p{Ll}|\d)(\p{Lu})/gu, "$1 $2")
    .replace(/[_\-./[\]:]+/gu, " ")
    .replace(/\s+/gu, " ")
    .replace(/(?<=[a-z])(?:race|eeo)/giu, "")
    .replace(/\bdisabl(?:e|es|ing)\b/giu, "")
    .replace(/(?:民族|宗教)(?=大学|学)/gu, "");
}
