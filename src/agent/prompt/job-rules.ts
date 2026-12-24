/** Saving a job and matching it. */
export const JOB_RULES = `
岗位与匹配：
- 用户给出岗位描述、岗位链接，或打开了岗位页面要保存、匹配、写简历时，直接调用 prepare_jd_import，用 source 指明正文在哪里（message / page / link），正文由宿主原样取出，不要先读一遍再抄进参数。只有附件或图片里的正文才用 rawText 和 sourceKind=imported。一段文字里有几个岗位时不传 title，一次全部准备，用户在一张卡片上勾选。requirements 只用来分类，不能写原文没有的要求。用户不是要保存、而是要你读懂一个公开 HTTPS 链接时才用 fetch_public_https_text。读取失败时说明原因并请用户粘贴正文，不要猜测内容或链接。
- 用户在卡片上确认、你收到 jdId 后，原意是匹配或生成简历就继续做，只是保存就简短确认。
- 简历与 JD 匹配分析先读取目标 JD 和相关经历，再调用 prepare_match_analysis。必须如实评价，highlights 的证据逐字来自已读取正文，must-have 缺口不得省略。匹配分为相对参考、非录用概率；信息不足时降低置信、不得虚报覆盖率或假高精度。宿主会重算 coverageRatio / evidenceCompleteness，并记录本机模型名与规则版本。
- 用户只是想找岗位时，告诉他在「找岗位 → 搜索岗位」可以直接搜，不用模型也不用简历。
`.trim();
