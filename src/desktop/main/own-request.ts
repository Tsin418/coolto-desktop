/** Context the host adds below what the user typed. */
const HOST_BLOCKS = /<([a-z_]+)>[\s\S]*?<\/\1>/gu;
const ABOUT_THE_DRAFT = /改|删|去掉|缩短|精简|润色|优化|换成|加上|加进|加到|写进|写入|补充|补写|重写|继续|生成|\b(?:edit|add|change|rewrite|shorten|remove|delete|replace|continue|generate)\b/iu;
const ASKS = /[？?]\s*$|^(?:请|麻烦)?你?(?:帮我|给我|替我|怎么|如何|为什么|什么是|能不能|可不可以|讲讲|讲一下|说说|介绍一下|解释一下|分析一下|看看|看一下|推荐|查一下)|^(?:please|can you|could you|how|what|why|which|when|where|who|tell me|explain|give me)\b/iu;

const ONE_MORE_THING = /然后|接着|同时|顺便|顺带|另外|还有|还要|并且|再(?:帮|给|写|查|看|分析|推荐|告诉)|并(?:帮|给|写|查|分析|推荐|告诉|投|发)|\b(?:and then|also|as well|afterwards|after that)\b/iu;

/** Another text or answer in the same sentence, and more than one resume. */
const OTHER_RESULT = /求职信|自荐信|推荐信|邮件|招呼|开场白|自我介绍|面试|匹配(?:度|分析|报告)|\b(?:cover letter|e-?mail|message|interview|introduction)\b/iu;
const SEVERAL = /各(?:写|来|做|出|生成)?一?份|分别|[两二三四五几多2-9]\s*(?:份|个版本|版)|每(?:个|份)岗位|中英文|\b(?:both|each|two|three)\b/iu;

/** The message asks for something besides the resume, so the run must go on after it is written. */
export function asksForMore(value: string | undefined): boolean {
  const own = value?.replace(HOST_BLOCKS, "") ?? "";
  return [ONE_MORE_THING, OTHER_RESULT, SEVERAL].some((wording) => wording.test(own));
}

/**
 * A question or request of its own. While a resume waits for more facts, such a message is not
 * an answer to that: it was taken for one, and the reply the user wanted disappeared.
 */
export function asksSomethingElse(value: string | undefined): boolean {
  const own = value?.replace(HOST_BLOCKS, "").trim();
  return Boolean(own) && ASKS.test(own!) && !ABOUT_THE_DRAFT.test(own!);
}
