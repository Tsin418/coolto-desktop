/**
 * COOLTO_UPDATE_FEED_URL points the updater at a local feed (scripts/update-feed-server.mjs).
 * Whoever names the feed decides what gets installed, so a packaged app accepts only this
 * computer; empty means the address in app-update.yml, written by electron-builder.
 */
export function updateFeedOverride(value: string | undefined, isPackaged: boolean): string {
  const text = value?.trim() ?? "";
  if (!text || !isPackaged) return text;
  try {
    const { hostname } = new URL(text);
    return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]" ? text : "";
  } catch {
    return "";
  }
}
