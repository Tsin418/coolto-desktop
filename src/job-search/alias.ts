/**
 * The other word sites most often use for a role: Tencent writes "后台开发" where others write "后端".
 * Asked once of a source that found little. Each pair must count as one role in `keywordScore`.
 */
import { chineseKeyword, englishKeyword } from "./keywords.js";

const OTHER: Record<"zh" | "en", Record<string, string>> = {
  zh: {
    后端: "后台开发", 后端开发: "后台开发", 后端工程师: "后台开发", 服务端: "后台开发", 服务端开发: "后台开发",
    后台开发: "后端", 前端: "web开发", 前端开发: "web开发", 产品经理: "产品策划", 风控: "风险管理",
  },
  en: {
    backend: "server engineer", "backend engineer": "server engineer", frontend: "web developer", "frontend engineer": "web developer",
    "software engineer": "software developer", "product manager": "product owner", "data analyst": "data analytics", quantitative: "quant",
  },
};

export function aliasOf(keyword: string, words: "zh" | "en"): string | undefined {
  const asked = (words === "zh" ? chineseKeyword(keyword) : englishKeyword(keyword))?.toLowerCase().replace(/\s+/gu, " ");
  return asked && Object.hasOwn(OTHER[words], asked) ? OTHER[words][asked] : undefined;
}
