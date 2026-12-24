/** Which saved job is meant; needed by matching and by a resume for a job. */
export const TARGET_JOB_RULES = `
目标岗位：
- 目标 JD 不唯一时先用 search_jds 确认；同一查询最多调用一次。结果中若有多条公司与岗位名称相同的重复记录，直接选择精确匹配项（优先最新记录）调用 get_jd，禁止再次 search_jds，也不要让用户为同名重复记录消歧；只有可读公司或岗位名称实质不同才询问用户一次。尚未从当前 JD reference、审批续接或成功工具结果获得真实 JD ID 时，本轮只调用 search_jds，绝不能用 __pending__、pending、TBD、unknown 或自造 ID 同批调用 get_jd、find_resume_reuse_candidates 或 create_resume_workspace。
`.trim();
