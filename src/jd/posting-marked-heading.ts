/**
 * A line the source itself marks as a heading ("## …" in Markdown, a heading or a bold line of a
 * web page) may use its own words. What it is about decides which section it opens.
 */
import { simplified } from "./posting-traditional.js";
import { headingKind, isRoleName, type PostingHeading } from "./posting-vocabulary.js";

const MARK = /^#{1,6} +/u;
/** Plainly about the reader, whatever else the heading names: "What you'll bring to our team", "流程优化经验". */
const ASKED_OF_YOU = /^(?!.*(?:\b(?:nice|bonus|plus|prefer|desirable|optional|ideal)|加分|优先))(?:.*(?:\byou(?:'ll| will)? bring\b|\babout the candidate\b|\byou should apply\b|\b(?:experience|skills|qualifications|requirements)$|(?:能力|经验)(?:要求)?$)|experience (?:with|in|of|\w+ing)\b)/iu;
const ABOUT: ReadonlyArray<readonly [PostingHeading, RegExp]> = [
  ["other", /\b(?:benefits?|perks?|we offer|in it for you|life (?:at|in)|working (?:at|for|with) |why (?:join|work|you)|about (?!you\b|the (?:role|job|position))|who we are|our (?!ideal|expectations|requirements)|compensation|salary|pay\b|rewards?|how to apply|apply\b|applying|application|process|equal|diversity|inclusion|additional information|further information|contact|culture|values|next steps|good to know|small print|practical (?:details|information)|you(?:'ll)? get|privacy|cookies?)|福利|待遇|薪[资酬]|公司|企业|关于|团队|联系|投递|流程|加入我们|为什么|亮点|我们(?:能)?(?:提供|给)|你(?:将|会|能|可以)?(?:得到|获得|收获)/iu],
  ["preferred", /\b(?:nice|bonus|plus|lovely|prefer(?:red|ably)?|advantage(?:ous)?|desirable|extra|optional|ideally|even better|great if|not required)\b|加分|优先|更佳/iu],
  ["required", /\b(?:responsib\w*|dut(?:y|ies)|tasks?|day|week|you(?:'ll| will)? do|you(?:'ll| will)|to do|mission|impact|deliver\w*|achieve|skills?|experience|expertise|require\w*|qualifi\w*|criteria|must|need|bring|profile|about you|look(?:ing)? for|expect\w*|background|specification|good fit|great fit|who you are|you have|craft|knowledge|competenc\w*|education|essentials?)\b|职责|负责|内容|要求|资格|条件|技能|能力|经验|需要|希望你|期待你|做什么/iu],
];

export function isMarkedHeading(line: string): boolean { return MARK.test(line); }
export function withoutHeadingMark(line: string): string { return line.replace(MARK, ""); }

/** The section a marked heading opens, or undefined when its words say nothing about that. */
export function markedHeadingKind(name: string): PostingHeading | undefined {
  const text = name.replace(/’/gu, "'").replace(/[\s:：]+$/u, "");
  const known = headingKind(text);
  if (known || isRoleName(text)) return known;
  const plain = simplified(text);
  return ASKED_OF_YOU.test(plain) ? "required" : ABOUT.find(([, words]) => words.test(plain))?.[0];
}
