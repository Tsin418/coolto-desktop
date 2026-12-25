import type { ApplicationDeliveryMethod } from "./delivery-method.js";
import type { ApplicationRecord } from "./types.js";

export type ApplicationChannel = { key: string; site?: string; method?: ApplicationDeliveryMethod };

/** A person who passes the resume on is the channel, wherever the job itself is published. */
const BY_PERSON = new Set<ApplicationDeliveryMethod>(["email_fill", "referral", "headhunter", "offline"]);

const PLATFORMS: readonly [string, string][] = [
  ["zhipin.com", "BOSS 直聘"], ["liepin.com", "猎聘"], ["zhaopin.com", "智联招聘"], ["51job.com", "前程无忧"],
  ["lagou.com", "拉勾"], ["nowcoder.com", "牛客"], ["shixiseng.com", "实习僧"], ["maimai.cn", "脉脉"],
  ["yingjiesheng.com", "应届生求职网"], ["iguopin.com", "国聘"], ["ncss.cn", "国家大学生就业服务平台"],
  ["linkedin.com", "LinkedIn"], ["indeed.com", "Indeed"], ["glassdoor.com", "Glassdoor"], ["jobsdb.com", "JobsDB"],
];

/** The job site by its name; a company's own page, or the system it hires through, goes by the company. */
export function channelOf({ deliveryMethod: method, targetUrl, companyName }: ApplicationRecord): ApplicationChannel {
  if (targetUrl && !BY_PERSON.has(method)) {
    try {
      const host = new URL(targetUrl).hostname.toLowerCase();
      const platform = PLATFORMS.find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1];
      const site = platform ?? (companyName?.trim() || host.replace(/^www\./u, ""));
      if (site) return { key: `site:${site}`, site };
    } catch { /* counted by its method */ }
  }
  return { key: `method:${method}`, method };
}
