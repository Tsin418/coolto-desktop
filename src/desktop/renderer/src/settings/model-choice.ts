import { addressHost } from "../../../../agent/provider-address.js";
import { modelConcern } from "../../../../agent/provider-model-names.js";
import { presetFor } from "./ai-provider-presets.js";

/**
 * Which model of a service to suggest, best first. Only names the service itself lists are ever
 * offered: these are patterns, so a newer version is picked up without a change here. Chosen for
 * tool calls, a window of 1M tokens and a low price (openrouter.ai/api/v1/models, 2026-12-24).
 */
const PREFERRED: Readonly<Record<string, readonly RegExp[]>> = {
  deepseek: [/^deepseek-flash$/u, /^deepseek-v[\d.]+-flash$/u, /flash/u],
  dashscope: [/^qwen[\d.]+-plus$/u, /^qwen[\d.]+-flash$/u, /^qwen-plus$/u, /^qwen[\d.]+-max$/u],
  volcengine: [/^doubao-seed-[\d-]+-turbo-\d{6}$/u, /^doubao-seed-[\d-]+-lite-\d{6}$/u, /^doubao-seed-[\d-]+-\d{6}$/u, /^doubao-seed-/u],
  moonshot: [/^kimi-k[\d.]+$/u, /^kimi-k[\d.]+-pro$/u, /^kimi-latest$/u, /^kimi-/u],
  zhipu: [/^glm-[\d.]+-flash$/u, /^glm-[\d.]+-air$/u, /^glm-[\d.]+$/u],
  minimax: [/^minimax-m[\d.]+-flash$/iu, /^minimax-m[\d.]+$/iu],
  siliconflow: [/^deepseek-ai\/deepseek-v[\d.]+-flash$/iu, /^deepseek-ai\/deepseek-v[\d.]+$/iu, /^qwen\/qwen[\d.]+-/iu],
  qianfan: [/^ernie-[\d.]+-flash/u, /^deepseek-v[\d.]+-flash$/u, /^ernie-[\d.]+-turbo/u, /^ernie-/u],
  tokenhub: [/^hy[\d.]+-flash$/u, /^deepseek-v[\d.]+-flash$/u, /^hy[\d.]+$/u, /^hunyuan-/u],
  openai: [/^gpt-[\d.]+-luna$/u, /^gpt-[\d.]+-mini$/u, /^gpt-[\d.]+-terra$/u, /^gpt-[\d.]+$/u],
  anthropic: [/^claude-haiku-[\d-]+$/u, /^claude-sonnet-[\d-]+$/u],
  gemini: [/^gemini-[\d.]+-flash$/u, /^gemini-[\d.]+-flash-lite$/u, /^gemini-[\d.]+-flash/u],
  openrouter: [/^deepseek\/deepseek-v[\d.]+-flash$/u, /^openai\/gpt-[\d.]+-luna$/u, /^anthropic\/claude-haiku-[\d.]+$/u],
};
/** For a server that is not one of ours: a relay, or a model on this computer. */
const ANYWHERE = [...new Set([
  ...Object.values(PREFERRED).flatMap((patterns) => patterns.slice(0, 2)), /^qwen[\d.]+/iu, /^gpt-oss/iu, /^glm/iu,
])];
/** How many suggestions are tried in turn when a service lists a model the account may not use. */
const TRIED = 3;

function patternsFor(baseUrl: string): readonly RegExp[] {
  // Aliyun now gives each workspace a host of its own.
  const service = addressHost(baseUrl).endsWith(".maas.aliyuncs.com") ? "dashscope" : presetFor(baseUrl);
  return PREFERRED[service.replace(/-intl$/u, "")] ?? ANYWHERE;
}

/** The newest model of each pattern, best first. Empty when none of the listed names is known to suit. */
export function suggestedModels(baseUrl: string, listed: readonly string[]): string[] {
  const picks: string[] = [];
  for (const pattern of patternsFor(baseUrl)) {
    // A newer version is not suggested when it is known to take no tools at this address.
    const usable = listed.filter((item) => pattern.test(item) && modelConcern(baseUrl, item) !== "noTools");
    for (const id of usable.sort(newestFirst)) {
      if (!picks.includes(id)) { picks.push(id); break; }
    }
  }
  return picks.slice(0, TRIED);
}

/** For the list the user searches: the suggestions, then the rest by name with newer versions first. */
export function orderedModels(baseUrl: string, listed: readonly string[]): string[] {
  const suggested = suggestedModels(baseUrl, listed);
  return [...suggested, ...listed.filter((id) => !suggested.includes(id)).sort((left, right) =>
    family(left).localeCompare(family(right)) || newestFirst(left, right))];
}

function family(id: string): string {
  return id.toLowerCase().replace(/[\d.].*$/u, "");
}

/** `v4.1` before `v4`, `3.10` before `3.9`; the shorter name first when the versions are the same. */
function newestFirst(left: string, right: string): number {
  const [a, b] = [numbers(left), numbers(right)];
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (b[index] ?? -1) - (a[index] ?? -1);
    if (difference) return difference;
  }
  return left.length - right.length || left.localeCompare(right);
}

function numbers(id: string): number[] {
  return (id.match(/\d+/gu) ?? []).map(Number);
}
