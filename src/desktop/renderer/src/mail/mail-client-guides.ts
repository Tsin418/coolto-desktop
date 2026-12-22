import type { MailConnectionProvider } from "@desktop/types";

export interface MailClientGuide {
  name: string;
  /** The account that owns the client: Google or Microsoft. */
  owner: string;
  steps: readonly { text: string; link?: { label: string; url: string } }[];
  limits: readonly string[];
  idExample: string;
  permissionsUrl: string;
}

/** Checked against the providers' public documentation in December 2026. */
export const MAIL_CLIENT_GUIDES: Record<MailConnectionProvider, MailClientGuide> = {
  gmail: {
    name: "Gmail",
    owner: "Google",
    steps: [
      {
        text: "登录 Google Cloud，新建或选择一个项目，启用 Gmail API。",
        link: { label: "打开 Gmail API", url: "https://console.cloud.google.com/apis/library/gmail.googleapis.com" },
      },
      {
        text: "完成 Google Auth Platform 的“开始使用”。受众选 Personal：只有创建项目的账号能登录。没有这个选项时选 External，并把自己的邮箱加为测试用户。",
        link: { label: "打开 Google Auth Platform", url: "https://console.cloud.google.com/auth/overview" },
      },
      {
        text: "新建客户端，应用类型选“桌面应用（Desktop app）”。",
        link: { label: "打开客户端列表", url: "https://console.cloud.google.com/auth/clients" },
      },
      { text: "把客户端 ID 和客户端密钥填到下面。完整的密钥只在创建时显示一次。" },
    ],
    limits: [
      "选了 External 并停留在测试状态时，Google 会让授权在 7 天后失效，需要重新连接。",
      "公司或学校的 Google 账号可能需要管理员允许。",
    ],
    idExample: "xxxx.apps.googleusercontent.com",
    permissionsUrl: "https://myaccount.google.com/permissions",
  },
  outlook: {
    name: "Outlook",
    owner: "Microsoft",
    steps: [
      {
        text: "登录 Microsoft Entra，进入“应用注册（App registrations）”，新建注册。受支持的账户类型选“任何 Entra ID 租户 + 个人 Microsoft 账户”。",
        link: { label: "打开 Microsoft Entra", url: "https://entra.microsoft.com/" },
      },
      { text: "在“身份验证（Authentication）”里添加重定向 URI：平台选“移动和桌面应用”，地址填 http://localhost。" },
      { text: "把“应用程序（客户端）ID”填到下面。不需要密钥。" },
    ],
    limits: [
      "注册应用需要有 Azure 账号；公司或学校邮箱可能还要管理员批准。",
      "连续 90 天没有使用时，Microsoft 会让授权失效，需要重新连接。",
    ],
    idExample: "00000000-0000-0000-0000-000000000000",
    permissionsUrl: "https://account.live.com/consent/Manage",
  },
};
