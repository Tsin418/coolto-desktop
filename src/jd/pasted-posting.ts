/** Finds the posting the Agent means among what the user sent, so that it is never copied by a model. */
import { namesCompany } from "./duplicates.js";
import { isRoleName } from "./posting-vocabulary.js";
import { hasRequirementSections, readJdTextHints } from "./requirement-lines.js";
import { splitPostings } from "./several-postings.js";

const ASKING = /^(?:请|帮|麻烦|把|我想|我要|保存|分析(?!师)|匹配|看看|看下|看一下|根据|按照?|为)(?=.*(?:岗位|职位|JD|简历|匹配|投递)).{2,60}$/iu;
/** Not the one of "https://". */
const COLON = /[:：](?!\/\/)/u;
/** Longer than a remark about a posting that was sent before. */
const COULD_BE_A_POSTING = 60;
const NOT_FOUND = "用户发来的文字里没有找到这个岗位的正文。title 请照抄原文；正文在附件或图片里时，用 rawText 传入";
const UNCLEAR = "用户后来又发了一段较长的文字，不能确定要保存哪一段。请照抄那个岗位的名称，用 title 传入";

/**
 * `messages`: oldest first. A posting saved under the name of another job would mislead every later
 * step, so without a message that fits the Agent is asked to say which one it means.
 */
export function messageWithJob(
  messages: readonly string[], { title, company }: { title?: string | undefined; company?: string | undefined },
): string {
  const latestFirst = messages.toReversed();
  const text = title ? naming(latestFirst, title, company) : latestPosting(latestFirst);
  if (!text) throw new Error(NOT_FOUND);
  return withoutRequest(text);
}

function latestPosting(latestFirst: readonly string[]): string | undefined {
  const at = latestFirst.findIndex(hasRequirementSections);
  if (at > 0 && latestFirst.slice(0, at).some((text) => text.length >= COULD_BE_A_POSTING)) throw new Error(UNCLEAR);
  return latestFirst[at];
}

function naming(latestFirst: readonly string[], title: string, company: string | undefined): string | undefined {
  const literal = latestFirst.filter((text) => squeeze(text).includes(squeeze(title)));
  const named = literal.length ? literal : latestFirst.filter((text) => namesAlike(text, title));
  // Two employers can look for the same role.
  const byEmployer = company ? named.filter((text) => namesCompany(text, company)) : [];
  const found = byEmployer.length ? byEmployer : named;
  return found.find(hasRequirementSections)
    ?? found.toSorted((left, right) => right.length - left.length)[0]
    // The Agent used its own words for the posting that was just sent.
    ?? latestFirst.slice(0, 1).find(hasRequirementSections);
}

function namesAlike(text: string, title: string): boolean {
  const plain = squeeze(title.replace(/[（(【[][^）)】\]]*[）)】\]]/gu, ""));
  if (plain.length >= 2 && squeeze(text).includes(plain)) return true;
  const parts = splitPostings(text);
  const names = parts.length ? parts.map((part) => part.title) : [readJdTextHints(text).title ?? ""];
  return names.some((name) => name !== "" && alike(name, title));
}

/** "帮我保存这个岗位：" is not part of the posting below it, or behind it on the same line. */
function withoutRequest(text: string): string {
  const [first = "", ...rest] = text.trim().split("\n");
  const mark = COLON.exec(first);
  const [asked, behind] = mark ? [first.slice(0, mark.index), first.slice(mark.index + 1).trim()] : [first, ""];
  const posting = [...(behind ? [behind] : []), ...rest].join("\n").trim();
  const isRequest = ASKING.test(asked.trim()) && !asked.split(/\s+/u).some(isRoleName);
  return isRequest && posting ? posting : text.trim();
}

export function alike(left: string, right: string): boolean {
  const [one, other] = [squeeze(left), squeeze(right)];
  return one.includes(other) || other.includes(one);
}

export function squeeze(value: string): string {
  return value.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase();
}
