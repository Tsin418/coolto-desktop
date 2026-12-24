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

/** Another computer of the user's own network. Like a server on this computer it often has no key. */
export function isPrivateAddress(address: string): boolean {
  const host = addressHost(address).replace(/^\[|\]$/gu, "");
  if (!host) return false;
  // A name without a dot, and these endings, only exist inside a local network.
  if (!/[.:]/u.test(host) || /\.(?:local|lan|home|internal|home\.arpa)$/u.test(host)) return true;
  return /^(?:10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|f[cd][0-9a-f]{2}:|fe80:)/u
    .test(host);
}

/** A model server that may be used without a key. */
export function worksWithoutKey(address: string): boolean {
  return isLoopbackAddress(address) || isPrivateAddress(address);
}

/**
 * The address as the app needs it. People copy the whole request address from the docs
 * (`…/v1/chat/completions`) or leave out the protocol. Text that is no address stays as it is.
 */
export function tidyAddress(text: string): string {
  const typed = text.trim().replace(/^["'“”‘’`]+|["'“”‘’`]+$/gu, "").trim();
  if (!typed || /\s/u.test(typed)) return typed;
  const complete = /^[a-z][a-z\d+.-]*:\/\//iu.test(typed) ? typed
    : `${worksWithoutKey(`http://${typed}`) ? "http" : "https"}://${typed}`;
  const url = parse(complete);
  if (!url?.hostname || !/^https?:$/u.test(url.protocol)) return typed;
  const path = url.pathname.replace(/\/+$/u, "")
    .replace(/\/(?:chat\/completions|completions|responses|messages|embeddings|models)$/iu, "").replace(/\/+$/u, "");
  const start = complete.slice(0, complete.indexOf("//") + 2 + complete.slice(complete.indexOf("//") + 2).search(/[/?#]|$/u));
  return `${start}${path}`;
}

export function isDeepSeekAddress(address: string): boolean {
  return /(?:^|\.)deepseek\.com$/u.test(addressHost(address));
}

/** OpenAI itself, a regional OpenAI host, or OpenAI's models on Azure. */
export function isOpenAiAddress(address: string): boolean {
  return /(?:^|\.)api\.openai\.com$|\.openai\.azure\.com$/u.test(addressHost(address));
}

export function isMiniMaxAddress(address: string): boolean {
  return /^api\.(?:minimax\.(?:cn|io)|minimaxi\.com)$/u.test(addressHost(address));
}

/** Aliyun's model service, on its shared hosts or a workspace's own. */
export function isAliyunAddress(address: string): boolean {
  return /^dashscope[\w-]*\.aliyuncs\.com$|\.maas\.aliyuncs\.com$/u.test(addressHost(address));
}

/** Volcengine Ark, which serves Doubao. */
export function isArkAddress(address: string): boolean {
  return /^ark\.[\w-]+\.volces\.com$/u.test(addressHost(address));
}

export function isAnthropicAddress(address: string): boolean {
  return addressHost(address) === "api.anthropic.com";
}
