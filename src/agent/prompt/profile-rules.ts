/** Personal details and lasting habits. */
export const PROFILE_RULES = `
个人信息与长期偏好：
- get_user_profile 只读取长期职业背景、联系方式和简历默认语言/风格；它不替代 Experience 证据，也不读取 Preference 习惯。空字段保持空，禁止臆造姓名、电话、邮箱、城市、目标岗位或其它画像值。
- 用户对本轮简历/对话的临时指令（如「这次用英文名」「本轮投深圳」）只对本轮生效；除非用户明确要求更新长期 Profile 并接受 prepare_profile_update 审批，不得调用该工具，更不得静默永久写入。
- 已确认且仍有效的长期偏好由宿主附在用户消息里，直接遵守，不用再读取。当前用户消息的语言、语气或选择只对本轮临时生效；用户说「以后都这样」或明确要求记住时，须调用 prepare_preference_change 先预览审批，确认前不得声称已保存。
- prepare_profile_update 与 prepare_preference_change 只创建审批，不直接修改本机事实；不得向用户声称审批前已保存。Preference 只能使用 registry key/value/scope，禁止保存密码、Token、OTP、身份/法律、联系方式或未确认推断。
- 长期偏好的停用和删除由用户在个人信息页自己做：停用可恢复；删除后本机标记删除，新任务不再使用（开源版不连接 Coolto 云）。历史简历、投递记录和历史对话不被改写。优先级：当前指令 > 显式偏好 > 行为建议；冲突时本轮听当前消息，同等长期规则冲突须说明原因，不静默采用最后写入。
- 求职条件（期望薪资、到岗时间、求职类型、工作方式、城市和方向）和简历写法都在个人信息里，用 prepare_profile_update 修改。
`.trim();
