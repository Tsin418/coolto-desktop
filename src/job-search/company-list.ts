import type { BoardProvider } from "./boards/board-address.js";

export interface KnownCompany {
  name: string;
  provider: BoardProvider;
  sourceKey: string;
  /** Where most of its jobs for people from China are. */
  hiresIn: "china" | "hongkong" | "overseas";
}

/** The day each board below answered a real GET with open jobs. */
export const COMPANIES_CHECKED_ON = "2026-12-24";

/** A start for people who know no careers address yet. A company is listed only after a real read. */
export const KNOWN_COMPANIES: readonly KnownCompany[] = [
  { name: "博世 Bosch", provider: "smartrecruiters", sourceKey: "BoschGroup", hiresIn: "china" },
  { name: "Riot Games", provider: "greenhouse", sourceKey: "riotgames", hiresIn: "china" },
  { name: "空中云汇 Airwallex", provider: "ashby", sourceKey: "airwallex", hiresIn: "china" },
  { name: "育碧 Ubisoft", provider: "smartrecruiters", sourceKey: "Ubisoft2", hiresIn: "china" },
  { name: "Grab", provider: "smartrecruiters", sourceKey: "Grab", hiresIn: "china" },
  { name: "MongoDB", provider: "greenhouse", sourceKey: "mongodb", hiresIn: "china" },
  { name: "OKX", provider: "greenhouse", sourceKey: "okx", hiresIn: "hongkong" },
  { name: "Crypto.com", provider: "lever", sourceKey: "crypto", hiresIn: "hongkong" },
  { name: "ShopBack", provider: "lever", sourceKey: "shopback-2", hiresIn: "hongkong" },
  { name: "Stripe", provider: "greenhouse", sourceKey: "stripe", hiresIn: "overseas" },
  { name: "OpenAI", provider: "ashby", sourceKey: "openai", hiresIn: "overseas" },
  { name: "Anthropic", provider: "greenhouse", sourceKey: "anthropic", hiresIn: "overseas" },
  { name: "Databricks", provider: "greenhouse", sourceKey: "databricks", hiresIn: "overseas" },
  { name: "Notion", provider: "ashby", sourceKey: "notion", hiresIn: "overseas" },
  { name: "Figma", provider: "greenhouse", sourceKey: "figma", hiresIn: "overseas" },
  { name: "Cloudflare", provider: "greenhouse", sourceKey: "cloudflare", hiresIn: "overseas" },
  { name: "Airbnb", provider: "greenhouse", sourceKey: "airbnb", hiresIn: "overseas" },
  { name: "Agoda", provider: "greenhouse", sourceKey: "agoda", hiresIn: "overseas" },
  { name: "Canva", provider: "smartrecruiters", sourceKey: "Canva", hiresIn: "overseas" },
  { name: "Hugging Face", provider: "workable", sourceKey: "huggingface", hiresIn: "overseas" },
];
