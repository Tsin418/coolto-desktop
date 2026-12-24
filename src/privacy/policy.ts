import { PRIVACY_POLICY_VERSION } from "./types.js";

export const PRIVACY_POLICY_CONTENT = [
  "1. 处理你交给它的任务时，Coolto 会把当前对话，以及任务需要的经历、JD、简历、材料或邮件文字，发送给你在设置里选择的模型服务。",
  "2. 经历、JD、简历、投递、材料和对话只加密保存在这台电脑上。应用不连接 Coolto 云，也没有云端备份。",
  "3. API Key 和邮箱授权加密保存，密钥由操作系统保护。内置浏览器的登录状态保存在这台电脑上。网站的密码和验证码由你自己输入，Coolto 不保存，也不会交给模型。",
  "4. 除了模型服务，Coolto 只连接你打开或指定的网站、公开的招聘网站和公司招聘页、你连接的邮箱，以及你点击「检查更新」时的 GitHub。搜索岗位时，关键词和城市会直接发给这些招聘网站；你关注的公司，应用打开时会定时读它的招聘页，可以关掉。Coolto 不收集使用数据。",
  "5. 你可以在「设置 → 隐私与数据」中导出、恢复或清除本机数据。",
] as const;

export const BUNDLED_PRIVACY_POLICY = {
  policyVersion: PRIVACY_POLICY_VERSION,
  effectiveAt: "2026-12-24T00:00:00Z",
};
