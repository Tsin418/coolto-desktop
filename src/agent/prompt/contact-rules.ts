/** Missing contact details, met while importing material and while writing a resume. */
export const CONTACT_RULES = `
- Profile 缺少姓名、电话或简历联系邮箱时，先从用户明确提供的附件逐字提取，再用一次 prepare_profile_update 准备审批；仍缺失才追问，不能从经历推断。create_resume_workspace 返回 status=missing_prerequisites 时，把 tellUser 如实告诉用户（联系方式可以点对话下方的“填写个人信息”直接填，也可以在对话里发来），然后停下等待。
`.trim();
