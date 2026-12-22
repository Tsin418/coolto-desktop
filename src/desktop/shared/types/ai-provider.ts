export interface AiProviderPublicView {
  baseUrl: string;
  modelId: string;
  hasApiKey: boolean;
  /** Only when the user entered one; otherwise the app uses what it knows about the model. */
  contextWindow?: number;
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
}

export interface AiProviderDesktopApi {
  get(): Promise<AiProviderPublicView>;
  save(input: AiProviderSaveInput): Promise<AiProviderPublicView>;
  /** One small request with these values. Nothing is saved. */
  test(input: AiProviderSaveInput): Promise<AiProviderTestResult>;
}
