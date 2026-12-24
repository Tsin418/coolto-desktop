import type { Api, Model } from "@earendil-works/pi-ai";
// The `*.models` modules hold data only. `providers/all` would pull every vendor's SDK
// into the desktop bundle. Listed: services reached with a plain key over HTTP.
import { ANT_LING_MODELS } from "@earendil-works/pi-ai/providers/ant-ling.models";
import { ANTHROPIC_MODELS } from "@earendil-works/pi-ai/providers/anthropic.models";
import { BASETEN_MODELS } from "@earendil-works/pi-ai/providers/baseten.models";
import { CEREBRAS_MODELS } from "@earendil-works/pi-ai/providers/cerebras.models";
import { DEEPSEEK_MODELS } from "@earendil-works/pi-ai/providers/deepseek.models";
import { FIREWORKS_MODELS } from "@earendil-works/pi-ai/providers/fireworks.models";
import { GOOGLE_MODELS } from "@earendil-works/pi-ai/providers/google.models";
import { GROQ_MODELS } from "@earendil-works/pi-ai/providers/groq.models";
import { HUGGINGFACE_MODELS } from "@earendil-works/pi-ai/providers/huggingface.models";
import { KIMI_CODING_MODELS } from "@earendil-works/pi-ai/providers/kimi-coding.models";
import { MINIMAX_MODELS } from "@earendil-works/pi-ai/providers/minimax.models";
import { MINIMAX_CN_MODELS } from "@earendil-works/pi-ai/providers/minimax-cn.models";
import { MISTRAL_MODELS } from "@earendil-works/pi-ai/providers/mistral.models";
import { MOONSHOTAI_MODELS } from "@earendil-works/pi-ai/providers/moonshotai.models";
import { MOONSHOTAI_CN_MODELS } from "@earendil-works/pi-ai/providers/moonshotai-cn.models";
import { NVIDIA_MODELS } from "@earendil-works/pi-ai/providers/nvidia.models";
import { OPENAI_MODELS } from "@earendil-works/pi-ai/providers/openai.models";
import { OPENCODE_MODELS } from "@earendil-works/pi-ai/providers/opencode.models";
import { OPENCODE_GO_MODELS } from "@earendil-works/pi-ai/providers/opencode-go.models";
import { OPENROUTER_MODELS } from "@earendil-works/pi-ai/providers/openrouter.models";
import { QWEN_TOKEN_PLAN_MODELS } from "@earendil-works/pi-ai/providers/qwen-token-plan.models";
import { QWEN_TOKEN_PLAN_CN_MODELS } from "@earendil-works/pi-ai/providers/qwen-token-plan-cn.models";
import { TOGETHER_MODELS } from "@earendil-works/pi-ai/providers/together.models";
import { XAI_MODELS } from "@earendil-works/pi-ai/providers/xai.models";
import { XIAOMI_MODELS } from "@earendil-works/pi-ai/providers/xiaomi.models";
import { ZAI_MODELS } from "@earendil-works/pi-ai/providers/zai.models";
import { ZAI_CODING_CN_MODELS } from "@earendil-works/pi-ai/providers/zai-coding-cn.models";

import { addressHost, isOpenAiAddress } from "./provider-address.js";

const list = (models: object): Model<Api>[] => Object.values(models) as Model<Api>[];
const OPENAI = list(OPENAI_MODELS);
const ALL = [
  OPENAI, ...[
    ANT_LING_MODELS, ANTHROPIC_MODELS, BASETEN_MODELS, CEREBRAS_MODELS, DEEPSEEK_MODELS,
    FIREWORKS_MODELS, GOOGLE_MODELS, GROQ_MODELS, HUGGINGFACE_MODELS, KIMI_CODING_MODELS,
    MINIMAX_MODELS, MINIMAX_CN_MODELS, MISTRAL_MODELS, MOONSHOTAI_MODELS, MOONSHOTAI_CN_MODELS,
    NVIDIA_MODELS, OPENCODE_MODELS, OPENCODE_GO_MODELS, OPENROUTER_MODELS, QWEN_TOKEN_PLAN_MODELS,
    QWEN_TOKEN_PLAN_CN_MODELS, TOGETHER_MODELS, XAI_MODELS, XIAOMI_MODELS, ZAI_MODELS,
    ZAI_CODING_CN_MODELS,
  ].map(list),
].flat();

/** The bundled DeepSeek entry every DeepSeek request has been built from. */
export const DEEPSEEK_TEMPLATE = DEEPSEEK_MODELS["deepseek-v4-flash"];

/**
 * Models pi-ai lists for the server behind `address`. One host can offer several services
 * and protocols: the entries of the configured path, then those of Chat Completions, lead.
 */
export function catalogueModelsAt(address: string): Model<Api>[] {
  if (isOpenAiAddress(address)) return OPENAI;
  // MiniMax's China service moved; the catalogue still names its former host.
  const host = addressHost(address).replace(/^api\.minimax\.cn$/u, "api.minimaxi.com");
  if (!host) return [];
  const rank = (model: Model<Api>) =>
    (address.replace("//api.minimax.cn/", "//api.minimaxi.com/").startsWith(model.baseUrl) ? 0 : 2) + (model.api === "openai-completions" ? 0 : 1);
  return ALL.filter((model) => addressHost(model.baseUrl) === host)
    .sort((left, right) => rank(left) - rank(right));
}

/** OpenAI's name for a dated snapshot (`gpt-5-mini-2025-08-07`) is listed without the date. */
export function findModel(models: readonly Model<Api>[], id: string): Model<Api> | undefined {
  const undated = id.replace(/-\d{4}-\d{2}-\d{2}$/u, "");
  return models.find((model) => model.id === id) ?? models.find((model) => model.id === undated);
}

/** OpenAI's own entry for an id, wherever it is served: relays pass requests on to OpenAI. */
export function findOpenAiModel(id: string): Model<Api> | undefined {
  return findModel(OPENAI, id);
}
