const OPEN = /\[[^\]\n]{1,20}\]|【[^】\n]{0,8}(?:填|姓名|公司|岗位|职位)[^】\n]{0,8}】|[{<]\p{Script=Han}{1,12}[}>]|_{3,}|(?<![A-Za-z])X{2,}(?![A-Za-z])|某某/gu;

/** "[到岗时间]" or "XX": a part the user still has to fill in. Brackets in the name of the job are not one. */
export function unfilledParts(text: string, jobName = ""): string[] {
  return [...new Set(text.match(OPEN) ?? [])].filter((part) => !jobName.includes(part));
}
