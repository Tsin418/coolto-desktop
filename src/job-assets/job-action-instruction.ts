export function buildJdActionInstruction(
  action: "generate" | "match",
  title: string,
  company?: string | null,
): string {
  return action === "generate"
    ? `请为${namedJob(title, company)}生成针对性简历。`
    : `请为${namedJob(title, company)}匹配经历库，并给出匹配结果。`;
}

export function buildInterviewQuestionsInstruction(title: string, company?: string | null): string {
  return `请根据我的经历和${namedJob(title, company)}，帮我准备面试问题与作答要点。`;
}

/** Two jobs often share a title; the company tells the Agent, and the user in the chat list, which one is meant. */
function namedJob(title: string, company?: string | null): string {
  return company?.trim() ? `「${company.trim()}」的岗位「${title}」` : `岗位「${title}」`;
}

export function buildAnalyzeJdPageInstruction(title: string, url: string): string {
  return `请分析当前浏览器中的岗位页面「${title}」并准备入库。页面地址：${url}。优先读取当前浏览器页面；若页面不可用，再抓取该公开链接。`;
}
