export const JD_SOURCE_KINDS = [
  "manual",
  "pasted",
  "browser",
  "imported",
] as const;

export type JdSourceKind = typeof JD_SOURCE_KINDS[number];

export function normalizeJdSourceUrl(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (trimmed.length > 4096) throw new Error("岗位链接不能超过 4096 个字符");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("岗位链接必须是完整的网址");
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error("岗位链接只能以 http:// 或 https:// 开头");
  }
  if (url.username || url.password) {
    throw new Error("岗位链接不能包含用户名或密码");
  }
  return url.toString();
}
