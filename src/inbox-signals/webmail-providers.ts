/**
 * Mail sites the built-in browser can read after the user signed in there. Gmail is left out:
 * Google does not let people sign in from a browser that is part of another app.
 */
export const WEBMAIL_PROVIDERS = [
  {
    id: "outlook", name: "Outlook.com",
    domains: [
      "outlook.live.com", "outlook.office.com", "outlook.cloud.microsoft", "outlook.office365.com",
      "login.live.com", "login.microsoftonline.com",
    ],
  },
  { id: "163", name: "163 邮箱", domains: ["mail.163.com"] },
  { id: "qq", name: "QQ 邮箱", domains: ["mail.qq.com"] },
] as const;

export type WebmailProviderId = typeof WEBMAIL_PROVIDERS[number]["id"];

export function webmailDomains(id: WebmailProviderId): string[] {
  return [...WEBMAIL_PROVIDERS.find((item) => item.id === id)!.domains];
}
