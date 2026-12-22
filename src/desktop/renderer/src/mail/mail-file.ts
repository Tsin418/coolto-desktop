import type { DesktopApi } from "@desktop/types";

/** What `MAX_MAIL_FILE_BYTES` of the main process allows; checked before the file is read. */
const MAX_BYTES = 20 * 1024 * 1024;

/** A mail saved to disk. `.msg` cannot be read, but gets told so instead of "unsupported file". */
export function isMailFile(file: { name: string }): boolean {
  return /\.(?:eml|msg)$/iu.test(file.name);
}

export async function mailFileText(api: Pick<DesktopApi, "mailConnections">, file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error("邮件文件超过 20MB，请复制正文后粘贴");
  return api.mailConnections.readMailFile(new Uint8Array(await file.arrayBuffer()));
}
