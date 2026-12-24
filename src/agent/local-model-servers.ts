import { listProviderModels } from "./provider-model-list.js";

export interface LocalModelServer {
  name: string;
  baseUrl: string;
  /** Empty: the server answers but has nothing to chat with yet. */
  models: string[];
}

/** Default ports of the usual model servers. Looked at only when the user asks. */
export const LOCAL_MODEL_SERVERS: ReadonlyArray<readonly [name: string, port: number]> = [
  ["Ollama", 11434], ["LM Studio", 1234], ["vLLM", 8000], ["llama.cpp / LocalAI", 8080],
  ["Jan", 1337], ["GPT4All", 4891], ["Xinference", 9997],
];
const TIMEOUT_MS = 800;

/** One GET of the model list per port, without any key, and only to this computer. */
export async function findLocalModelServers(
  servers = LOCAL_MODEL_SERVERS, timeoutMs = TIMEOUT_MS,
): Promise<LocalModelServer[]> {
  const found = await Promise.all(servers.map(async ([name, port]) => {
    const baseUrl = `http://127.0.0.1:${port}/v1`;
    const list = await listProviderModels({ baseUrl, apiKey: "", modelId: "" }, timeoutMs);
    return list.status === "ok" ? { name, baseUrl, models: list.models.slice(0, 50) } : undefined;
  }));
  return found.filter((server): server is LocalModelServer => Boolean(server));
}
