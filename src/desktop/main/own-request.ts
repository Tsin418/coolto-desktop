/** Context the host adds below what the user typed. */
const HOST_BLOCKS = /<([a-z_]+)>[\s\S]*?<\/\1>/gu;
const ABOUT_THE_DRAFT = /改|删|去掉|缩短|精简|润色|优化|换成|加上|加进|加到|写进|写入|补充|补写|重写|继续|生成|\b(?:edit|add|change|rewrite|shorten|remove|delete|replace|continue|generate)\b/iu;
const ASKS = /[？?]\s*$|^(?:请|麻烦)?你?(?:帮我|给我|替我|怎么|如何|为什么|什么是|能不能|可不可以|讲讲|讲一下|说说|介绍一下|解释一下|分析一下|看看|看一下|推荐|查一下)|^(?:please|can you|could you|how|what|why|which|when|where|who|tell me|explain|give me)\b/iu;

/**
 * A question or request of its own. While a resume waits for more facts, such a message is not
 * an answer to that: it was taken for one, and the reply the user wanted disappeared.
 */
export function asksSomethingElse(value: string | undefined): boolean {
  const own = value?.replace(HOST_BLOCKS, "").trim();
  return Boolean(own) && ASKS.test(own!) && !ABOUT_THE_DRAFT.test(own!);
}
