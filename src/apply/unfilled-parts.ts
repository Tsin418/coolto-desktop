/** "[到岗时间]" or "XX": a part the user still has to fill in. */
export function unfilledParts(text: string): string[] {
  const found = text.match(/\[[^\]\n]{1,20}\]|【[^】\n]{0,8}(?:填|姓名|公司|岗位|职位)[^】\n]{0,8}】|(?<![A-Za-z])X{2,}(?![A-Za-z])|某某/gu);
  return [...new Set(found ?? [])];
}
