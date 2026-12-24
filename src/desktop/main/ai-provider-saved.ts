import { worksWithoutKey } from "../../agent/provider-address.js";
import type { AiProviderConfig } from "../../ai-provider-config.js";
import { isSameAiProviderServer } from "./ai-provider-base-url.js";

/**
 * What the encrypted file holds: the service in use, as every earlier version wrote it, and the
 * other services the user connected. A file without `others` is one of an earlier version.
 */
export interface SavedAiProviders extends Partial<AiProviderConfig> {
  others?: AiProviderConfig[];
}

export function parseSavedProviders(text: string): SavedAiProviders {
  const value = JSON.parse(text) as SavedAiProviders;
  if (!value || typeof value !== "object") throw new Error("not a provider config");
  const others = (Array.isArray(value.others) ? value.others : []).filter((item) =>
    item && typeof item.baseUrl === "string" && typeof item.modelId === "string" && typeof item.apiKey === "string");
  return { ...value, others };
}

/** The service in use, without the others: the only part an AI call may see. */
export function inUse({ others: _others, ...active }: SavedAiProviders): Partial<AiProviderConfig> {
  return active;
}

/** One entry per server: a key belongs to the server it was entered for. */
export function savedFor(saved: SavedAiProviders, baseUrl: string): Partial<AiProviderConfig> | undefined {
  return [inUse(saved), ...saved.others ?? []]
    .find((item) => item.baseUrl && isSameAiProviderServer(item.baseUrl, baseUrl));
}

/** `next` is in use from now on; the service that was in use stays available. */
export function withInUse(saved: SavedAiProviders, next: AiProviderConfig): SavedAiProviders {
  const others = [inUse(saved), ...saved.others ?? []].filter((item): item is AiProviderConfig =>
    Boolean(item.baseUrl && item.modelId && (item.apiKey || worksWithoutKey(item.baseUrl)))
    && !isSameAiProviderServer(item.baseUrl!, next.baseUrl));
  return { ...next, others };
}

/** Nothing takes the place of a removed service that was in use: the user chooses who gets the next chat. */
export function without(saved: SavedAiProviders, baseUrl: string): SavedAiProviders {
  const active = inUse(saved);
  const removed = Boolean(active.baseUrl && isSameAiProviderServer(active.baseUrl, baseUrl));
  return {
    ...(removed ? {} : active),
    others: (saved.others ?? []).filter((item) => !isSameAiProviderServer(item.baseUrl, baseUrl)),
  };
}
