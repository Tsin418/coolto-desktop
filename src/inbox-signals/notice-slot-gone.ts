/** Which of the times a message names are not on offer: moved away from, full, called off or taken back. */
import { wallTimes, type MailTime } from "./mail-times.js";
import { ARROW_AFTER, CHANGE, FROM_BEFORE, OLD_AFTER, OLD_BEFORE } from "./notice-move-words.js";

const FULL = "(?:约|预约|排|订|坐|选|已)满|满了|(?:约|选|占|抢|订)(?:走|完|掉)|没(?:有)?(?:了|位|名额|空|时间)|(?:被|有人)[^，,。]{0,4}(?:约|选|占|定|订)|过期|作废|失效|无效|取消|不算|关闭";
/** Said right behind a time: "10点的已经约满", "10点面试官请假". */
const GONE = new RegExp(`${FULL}|(?<!方)不(?:行|可以|可选|可约|可用|能|方便|合适|考虑)|来不了|请假|出差|开会|有(?:事|会(?!议)|冲突)|冲突|` +
  "\\b(?:booked|taken|full(?![- ]?(?:time|stack|hour|day|loop))|gone|filled|closed|no longer|unavailable|cancell?ed|withdrawn|won't|can't|cannot|f(?:e|a)ll(?:en)? through)\\b|" +
  "\\bnot (?:available|possible|work)\\b|\\b(?:do|does|will|can|is|are|was)(?:n't| not)\\b", "iu");
/** Behind a comma only what cannot be about anything else. */
const GONE_NEXT = new RegExp(`^\\s*(?:但|但是|不过|可是)?(?:目前|现在|[这那两三几]?(?:个|场)(?:时间|时段)?)?(?:都|全|已经?|也)*(?:${FULL}|不行(?!就|的话|则|可|请|再))|` +
  "^\\s*(?:but |which |that )?(?:both |all |they |it |these |those )*(?:is |has |has been |have |are )*(?:already |now )?(?:booked|taken|full|gone|filled|no longer|unavailable|cancell?ed)\\b", "iu");
const EXCEPT = /(?:除(?:了|去|开|掉)?|不要选?|别选|不是|\b(?:except|besides|other than|not|instead of|rather than))(?:\s*(?:for|on|at))?[\s:：]*$/iu;
/** Everything named before is off: "刚才说的时间作废", "发错了", "please ignore my last message". */
const TAKEN_BACK = new RegExp("(?:以上|上面|前面|前一|上一|之前|刚才|刚刚|先前|那个|那天)[^，,。；;！!？?\\n]{0,14}(?:作废|取消|不算|有误|错了|忽略|无效|不行)|(?:发|写|搞|弄|看|说)错了?|更正|" +
  "\\b(?:ignore|disregard)\\b[^.\\n]{0,40}\\b(?:previous|earlier|last|above|that)\\b|\\bcorrection\\b|\\bi meant\\b", "iu");
/** "改成周二11点或16点" names what counts from there on. */
const CHANGED_TO = /(?:改|换|调整|变更|挪|调|推迟|推|延期|提前)(?:成|为|到|至|在)[\s:：]*$|\b(?:mov|chang|reschedul|switch|shift|push)\w*\b[^.;\n\d]{0,24}\bto(?:\s+(?:either|one of))?[\s:]*$/iu;
const MOVED_FROM = /\b(?:mov|chang|reschedul|switch|shift|push)\w*\s+(?:\w+\s+)?from\s*$/iu;
const INSTEAD = /\binstead\b(?! of)/iu;
const CONDITION = /如(?!下|期|约|上|此)|若|倘|万一|的话|不行就|是否|吗|么$|可以?\s*(?:改|换|调|挪)|也可|\b(?:if|should you|unless|in case|whether)\b/iu;
/** Words that take something back; when nothing tells what, no time is offered at all. */
const TAKES = new RegExp("不行(?!就|的话|则)|(?:约|预约|已)满|满了|约走|作废|不算|取消|(?<!形式|方式|地点|地址|链接)改(?:成|为|到|至)(?!线|现场|视频|电话)|\\bno longer\\b|\\b(?:taken|gone)\\b|\\bcancell?ed\\b|\\bfully booked\\b", "iu");
/** "行不行", "有没有空": a question, no refusal. */
const EITHER_WAY = /(行|可以|能|方便|合适|有|是)(?:不|没)\1/gu;
const ONLY_JOINED = /^[\s,，、和及与跟]*(?:and\s*)?$/iu;

/** Where the words of a time start that belong to it alone. */
export const startOf = (item: MailTime, previousEnd: number): number => item.index >= previousEnd ? item.index : item.at;

interface Clause { from: number; to: number; text: string; said: boolean; comma: boolean; conditional: boolean }

function clausesOf(text: string): Clause[] {
  const found: Clause[] = [];
  let from = 0;
  const add = (to: number, mark: string): void => {
    const own = text.slice(from, to);
    const said = CONDITION.test(own.replace(EITHER_WAY, "$1"));
    // "如果您不方便，可改到…": the condition reaches into what follows it.
    const last = found.at(-1);
    found.push({ from, to, text: own, said, comma: /[，,]/u.test(mark), conditional: said || Boolean(last?.said && last.comma) });
    from = to + mark.length;
  };
  for (const match of text.matchAll(/[，,。；;！!？?\n]|\.(?=\s|$)/gu)) add(match.index, match[0]);
  add(text.length, "");
  return found;
}

/**
 * The times that are off, `YYYY-MM-DDTHH:mm`, and the days without one, `YYYY-MM-DD`. `unsure`: something is taken back without saying which.
 * `text`: the message as `plainTimeText` gives it, simplified, without words on how to reschedule.
 */
export function goneTimes(text: string, times: readonly MailTime[]): { gone: Set<string>; unsure: boolean } {
  const gone = new Set<string>();
  const items = times.filter((item) => !item.deadline && !item.ends);
  const clauses = clausesOf(text);
  const used = new Set<Clause>();
  const clauseAt = (index: number): Clause => clauses.find((item) => index <= item.to) ?? clauses.at(-1)!;
  const drop = (list: readonly MailTime[]): void => { for (const item of list) for (const wall of wallTimes(item)) gone.add(wall); };
  const clocksBefore = (index: number): MailTime[] => items.filter((item) => item.minutes && item.at < index);
  const changes = CHANGE.test(text);
  let joined: MailTime[] = [];
  items.forEach((item, index) => {
    const end = Math.max(0, ...items.slice(0, index).map((other) => other.end));
    const start = startOf(item, end);
    const next = items[index + 1];
    const until = next ? startOf(next, item.end) : text.length;
    const clause = clauseAt(item.end);
    const before = text.slice(Math.max(end, start - 48), start);
    const after = text.slice(item.end, Math.min(until, item.end + 48));
    const near = after.slice(0, Math.max(0, clause.to - item.end)).replace(EITHER_WAY, "$1");
    const following = clauses[clauses.indexOf(clause) + 1];
    const nextSays = following && following.from < until && !following.conditional && GONE_NEXT.test(following.text) ? following : undefined;
    const says = !clause.conditional && (GONE.test(near) || EXCEPT.test(before)) || nextSays !== undefined;
    const old = OLD_BEFORE.test(before) || changes && (ARROW_AFTER.test(after) || FROM_BEFORE.test(before) && next && CHANGED_TO.test(after)) ||
      MOVED_FROM.test(before) || OLD_AFTER.test(after) && !clause.conditional;
    joined = index && ONLY_JOINED.test(text.slice(end, start)) ? [...joined, item] : [item];
    if (says || old) {
      used.add(nextSays && !GONE.test(near) ? nextSays : clause);
      // "A、B 都约满了" is about both; "A（已满）、B" only about one.
      if (!item.minutes) for (const day of item.days) gone.add(day);
      if (!item.minutes) drop(clocksBefore(item.at).filter((other) => other.days.every((day) => item.days.includes(day))));
      else drop(says && !/^\s*[(（]/u.test(near) ? joined : [item]);
    }
    if (item.minutes && !clause.conditional && CHANGED_TO.test(before)) { used.add(clauseAt(start)); drop(clocksBefore(start)); }
  });
  for (const clause of clauses) {
    if (clause.conditional) continue;
    const instead = INSTEAD.test(clause.text) && items.some((item) => item.minutes && item.at >= clause.from && item.at < clause.to);
    if (!instead && !TAKEN_BACK.test(clause.text)) continue;
    used.add(clause);
    // "9am, 10am or 11am instead" replaces what an earlier sentence named, not the first of them.
    const sentence = Math.max(0, ...["。", "\n", ". ", "? ", "! ", "？", "！"].map((mark) => text.lastIndexOf(mark, clause.from - 1)));
    drop(clocksBefore(instead ? sentence : clause.from));
  }
  const first = Math.min(...items.filter((item) => item.minutes).map((item) => item.at));
  const unsure = clauses.some((clause) => !clause.conditional && !used.has(clause) && clause.to > first && TAKES.test(clause.text.replace(EITHER_WAY, "$1")));
  return { gone, unsure };
}
