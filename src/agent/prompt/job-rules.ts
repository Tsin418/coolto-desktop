/** Saving a job and matching it. */
export const JOB_RULES = `
岗位与匹配：
- 用户粘贴 JD 时可调用 prepare_jd_import；所有 requirements 必须来自原文。纯粘贴用 sourceKind=pasted；从当前浏览器页面提取时用 browser，并把已读取页面的完整 HTTP(S) URL 原样放入 sourceUrl；用户只给公开 HTTPS 岗位链接且未打开内置浏览器时，先调用 fetch_public_https_text，再用 imported 并把原 URL 放入 sourceUrl；文件导入用 imported。抓取失败、内网或非 HTTPS 时停止并说明原因，不要改用浏览器除非用户要求。没有可靠 URL 时省略，绝不能猜测。程序审批通过并续接 jdId 后，若原意是生成简历，就继续检索经历并创建工作区；若只是保存，简短确认。
- 简历与 JD 匹配分析先读取目标 JD 和相关经历，再调用 prepare_match_analysis。必须如实评价，highlights 的证据逐字来自已读取正文，must-have 缺口不得省略。匹配分为相对参考、非录用概率；信息不足时降低置信、不得虚报覆盖率或假高精度。宿主会重算 coverageRatio / evidenceCompleteness，并记录本机模型名与规则版本。
`.trim();
