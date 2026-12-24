import type { AiUsagePrice, AiUsageView } from "./ai-usage.js";

export type { AiUsagePrice, AiUsageRow, AiUsageView } from "./ai-usage.js";

export interface AiProviderPublicView {
  baseUrl: string;
  modelId: string;
  hasApiKey: boolean;
  /** Only when the user entered one; otherwise the app uses what it knows about the model. */
  contextWindow?: number;
  /** Services connected before. Their keys stay with the host; switching needs no key. */
  others?: AiProviderPublicView[];
}

export interface AiProviderSaveInput {
  baseUrl: string;
  modelId: string;
  apiKey?: string;
  contextWindow?: number;
}

export interface AiProviderTestResult {
  /** `limited`: the service answers, but the model did not call the tool it was asked to call. */
  status: "ok" | "limited" | "failed";
  message: string;
  /** The service was reached and it was this model it refused. */
  otherModelMayWork?: true;
}

export type AiProviderModelList =
  | { status: "ok"; baseUrl: string; models: string[] }
  /** The key or the address does not work. */
  | { status: "refused"; message: string }
  /** No list, but the chat may still work with a model the user names. */
  | { status: "unavailable"; message: string };

export interface AiProviderDesktopApi {
  get(): Promise<AiProviderPublicView>;
  save(input: AiProviderSaveInput): Promise<AiProviderPublicView>;
  /** One small request with these values. Nothing is saved. */
  test(input: AiProviderSaveInput): Promise<AiProviderTestResult>;
  /** The models this key may use, as the service lists them. Nothing is saved. */
  models(input: Pick<AiProviderSaveInput, "baseUrl" | "apiKey">): Promise<AiProviderModelList>;
  /** Model servers running on this computer. Looked for only when the user asks. */
  localServers(): Promise<Array<{ name: string; baseUrl: string; models: string[] }>>;
  /** Switches to one of `others`. */
  use(baseUrl: string): Promise<AiProviderPublicView>;
  /** Forgets one service with its key. */
  forget(baseUrl: string): Promise<AiProviderPublicView>;
  /** What the model requests of this computer used. Counts only. */
  usage(): Promise<AiUsageView>;
  setUsagePrice(price: AiUsagePrice): Promise<AiUsageView>;
}
