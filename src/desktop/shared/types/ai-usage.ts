/** Counts for one model of one service. */
export interface AiUsageRow {
  /** Host and port of the service. */
  server: string;
  model: string;
  requests: number;
  /** The whole prompt, cached part included. */
  input: number;
  output: number;
  cacheRead: number;
  /** Answered, but the service did not say what it used. */
  unreported: number;
  /** Refused or broken off before anything was counted. */
  failed: number;
}

/** What the user says the service charges per million tokens, in their own currency. */
export interface AiUsagePrice {
  server: string;
  model: string;
  inputPrice?: number;
  outputPrice?: number;
}

export interface AiUsageView {
  today: AiUsageRow[];
  week: AiUsageRow[];
  month: AiUsageRow[];
  prices: AiUsagePrice[];
}
