/** Questions about a user-configured model address. An address that does not parse answers no. */

function parse(address: string): URL | undefined {
  try {
    return new URL(address.trim());
  } catch {
    return undefined;
  }
}

export function addressHost(address: string): string {
  return parse(address)?.hostname.toLowerCase() ?? "";
}

/** Same scheme, host and port. A key belongs to the server it was entered for. */
export function isSameServer(left: string, right: string): boolean {
  if (left.trim() === right.trim()) return true;
  const origin = parse(left)?.origin;
  return origin !== undefined && origin === parse(right)?.origin;
}

/** A model server on this computer (Ollama, LM Studio, vLLM), which usually has no key. */
export function isLoopbackAddress(address: string): boolean {
  const host = addressHost(address);
  return host === "localhost" || host.endsWith(".localhost") || host === "[::1]" ||
    host === "0.0.0.0" || /^127\.\d+\.\d+\.\d+$/u.test(host);
}

export function isDeepSeekAddress(address: string): boolean {
  return /(?:^|\.)deepseek\.com$/u.test(addressHost(address));
}

/** OpenAI itself, a regional OpenAI host, or OpenAI's models on Azure. */
export function isOpenAiAddress(address: string): boolean {
  return /(?:^|\.)api\.openai\.com$|\.openai\.azure\.com$/u.test(addressHost(address));
}
