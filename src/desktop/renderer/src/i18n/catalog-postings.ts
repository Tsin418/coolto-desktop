/** Collecting jobs: what was read from a pasted text, and jobs that have no company yet. */
export const postingMessages: Record<string, string> = {
  "在内置浏览器打开 {url}": "Open {url} in the built-in browser",
  "补公司": "Add company",
  "给“{title}”补公司": "Add the company of “{title}”",
  "这个岗位已经不在了": "This job is not there any more",
  "没写公司": "No company",
  "没认出公司": "No company found",
  "还有 {count} 个只对上部分关键词": "{count} more match only part of your words",
  "只对上部分关键词的岗位": "Jobs that match part of your words",
  "没认出，请填上": "Not found: add it",
  "没认出，可以补上": "Not found: you can add it",
  "没认出，填上或按回车跳过": "Not found: add it or press Enter",
  "认出 {count} 个岗位，核对后一起存下；要改哪个就点开它。": "Jobs found: {count}. Check them and save them together; open one to change it.",
  "其实是一个岗位": "This is one job",
  "另有 {count} 条相同的": "{count} more of the same",
  "这段文字太长，从最后一个“{title}”起没有读全：存下这些后，从它开始再贴一次。": "This text is too long and was cut off at the last “{title}”: save these, then paste again from there.",
  "一次最多认 {max} 个，读到“{title}”为止；后面如果还有，存下这些后从它后面再贴一次。":
    "At most {max} at a time, read up to “{title}”. If there are more after it, save these, then paste the rest.",
};
