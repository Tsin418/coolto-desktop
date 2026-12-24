/**
 * A block of settings as docs and chats hand it out (JSON, environment variables, code or a curl
 * command), taken apart into the fields of the form. Read on this computer and logged nowhere.
 */
export interface PastedConfig { baseUrl?: string; apiKey?: string; modelId?: string }

/** `name = value`, `"name": "value"`, `export NAME=value`, `$env:NAME="value"`, `name: value`. */
/** Only names that can stand for one of the three, so that `client = …` or `$env:` swallows nothing. */
const PAIR = /((?:[\w-]*[._])?[\w-]*(?:url|base|endpoint|host|key|token|model)[\w-]*)["']?\s*(?:=|:(?!\/\/))\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^\s,;'"{}()[\]\\]+))/giu;
const NAMES: ReadonlyArray<readonly [keyof PastedConfig, RegExp]> = [
  ["baseUrl", /(?:base_?url|api_?base|api_?url|endpoint|api_?host)$|^url$/iu],
  ["apiKey", /(?:api_?key|auth_?token|access_?token|secret_?key)$|^(?:key|token)$/iu],
  ["modelId", /model(?:_?id|_?name)?$/iu],
];
/** A stand-in from the docs, not a value: `$KEY`, `<your-key>`, `sk-xxxx`, `你的 Key`. */
const PLACEHOLDER = /^\$|^%\w+%$|[<>{}]|x{4,}|\*{3,}|\.\.\.|…|your[-_ ]|\p{Script=Han}|^(?:process\.env|os\.)/iu;
const ADDRESS = /^https?:\/\/[^\s"'`]+$/iu;

export function parsePastedConfig(text: string): PastedConfig | undefined {
  const found: PastedConfig = {};
  const put = (field: keyof PastedConfig, value: string): void => {
    if (value && !found[field] && !PLACEHOLDER.test(value) && (field !== "baseUrl" || ADDRESS.test(value))) found[field] = value;
  };
  for (const [, name, double, single, bare] of text.matchAll(PAIR)) {
    const plain = name!.replace(/[.-]/gu, "_");
    const field = NAMES.find(([, pattern]) => pattern.test(plain))?.[0];
    if (field) put(field, (double ?? single ?? bare ?? "").trim());
  }
  const curl = /(?:^|\s)curl(?:\.exe)?\s/iu.test(text);
  put("apiKey", /(?:authorization["']?\s*[:=]\s*["']?bearer|x-api-key["']?\s*:)\s*([^\s"'`\\]+)/iu.exec(text)?.[1] ?? "");
  if (curl) put("baseUrl", /https?:\/\/[^\s"'`\\]+/iu.exec(text)?.[0] ?? "");
  // One field alone is an ordinary paste into that field, unless the text clearly is settings.
  const count = Object.keys(found).length;
  return count >= 2 || (count === 1 && (curl || Boolean(found.baseUrl && found.baseUrl !== text.trim())))
    ? found : undefined;
}
