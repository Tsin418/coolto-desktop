// What a model's name alone tells. No imports of the request code: the window reads this too.
import { isOpenAiAddress } from "./provider-address.js";

/** Models that do something else than answer in a chat. */
export const NOT_FOR_CHAT = new RegExp([
  "embed", "rerank", "\\btts\\b", "-tts", "tts-", "\\basr\\b", "whisper", "transcri", "speech", "audio", "voice", "realtime",
  "-live\\b", "image", "imagen", "video", "\\bveo\\b", "\\bsora\\b", "wan\\d", "seedance", "seedream", "cogview", "cogvideo",
  "\\bflux\\b", "stable-diffusion", "dall-e", "kolors", "\\bocr\\b", "-ocr", "moderation", "guard\\b", "\\bbge\\b", "bge-", "\\bgte\\b",
  "gte-", "-mt\\b", "-mt-", "translat", "music", "\\bs2s\\b", "aqa$",
].join("|"), "iu");

export type ModelConcern = "notChat" | "noTools" | "smallWindow";

/** `moonshot-v1-8k`, `ernie-speed-128k` is fine: only windows too small for the instructions and tools. */
const SMALL_WINDOW = /(?:^|[-_])(?:[1248]|16|32)k(?:$|[-_])/iu;
/**
 * OpenAI's own docs: these take no tools through Chat Completions, as their reasoning cannot be
 * turned off (developers.openai.com/api/docs/guides/function-calling, 2026-12-25).
 */
const OPENAI_WITHOUT_TOOLS = /^gpt-6(?:\.\d+)?-(?:astra|sol)(?:-\d{4}-\d{2}-\d{2})?$/iu;

/** Why a model the user names is unlikely to do what the app needs. A hint: they may still use it. */
export function modelConcern(baseUrl: string, modelId: string): ModelConcern | undefined {
  const id = modelId.trim();
  if (!id) return undefined;
  if (NOT_FOR_CHAT.test(id)) return "notChat";
  if (isOpenAiAddress(baseUrl) && OPENAI_WITHOUT_TOOLS.test(id)) return "noTools";
  return SMALL_WINDOW.test(id) ? "smallWindow" : undefined;
}
