import { fileMessages } from "./catalog-files.js";
import { hostChatMessages } from "./catalog-host-chat.js";
import { hostErrorMessages } from "./catalog-host-errors.js";
import { resumeUsableMessages } from "./catalog-resume-usable.js";
import { appLocale, knownTexts } from "./locale.js";

const HAN = /\p{Script=Han}/u;
/** Names of jobs, companies and resumes stay as the user wrote them. */
const NAMES = /「[^」]*」|《[^》]*》|“[^”]*”/gu;

/** `keep` sets a name aside, so that no shorter text is translated inside it. */
type Replace = (text: string, keep: (name: string) => string) => string;

let sentences: Replace[] | undefined;

function sentence([source, english]: [string, string]): Replace {
  const names = [...source.matchAll(/\{(\w+)\}/gu)].map((match) => match[1]!);
  if (!names.length) return (text) => text.replaceAll(source, () => english);
  const pattern = source.split(/\{\w+\}/u)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("([^」》]*)");
  const find = new RegExp(pattern, "gu");
  return (text, keep) => text.replace(find, (_match, ...values: string[]) =>
    names.reduce((line, name, index) => line.replace(`{${name}}`, () => keep(values[index]!)), english));
}

/** The longest first, so that a sentence wins over a shorter one it contains. */
function known(): Replace[] {
  const fixed = Object.entries(knownTexts()).filter(([source]) => !source.includes("{"));
  sentences ??= [...fixed, ...[hostChatMessages, hostErrorMessages, fileMessages, resumeUsableMessages].flatMap(Object.entries<string>)]
    .filter(([source]) => HAN.test(source))
    .sort(([a], [b]) => b.length - a.length)
    .map(sentence);
  return sentences;
}

/**
 * English for text the app composed from its own sentences. Anything else, such as an answer
 * the model wrote in Chinese, contains words that are not ours and is left exactly as it is.
 */
export function translateSentences(text: string): string {
  if (appLocale.value === "zh-CN" || !HAN.test(text)) return text;
  const whole = hostChatMessages[text] ?? knownTexts()[text];
  if (whole) return whole;
  const kept: string[] = [];
  const keep = (name: string): string => `\uE000${kept.push(name) - 1}\uE001`;
  // A later sentence may have taken in the mark of an earlier name.
  const named = (line: string): string => kept.reduceRight(
    (all, name, index) => all.replace(`\uE000${index}\uE001`, () => name), line);
  const result = known().reduce((line, replace) => HAN.test(line) ? replace(line, keep) : line, text);
  if (HAN.test(named(result).replace(NAMES, ""))) return text;
  return named(result.replace(/[、；]/gu, "; ").replace(/。/gu, ". ")
    .replace(/([.;:!?])(?=[A-Z])/gu, "$1 ").replace(/ {2,}/gu, " ").replace(/ +$/gmu, ""));
}
