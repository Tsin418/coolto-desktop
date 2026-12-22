import { createHash } from "node:crypto";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { dirname } from "node:path";

export interface UpdateFileInfo {
  url: string;
  sha512?: string;
  size?: number;
}

export interface DownloadProgress {
  received: number;
  total: number | null;
  percent: number;
}

export interface DownloadUpdateInput {
  files: readonly UpdateFileInfo[];
  feedUrl: string;
  targetPath: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
  onProgress?: (progress: DownloadProgress) => void;
}

export async function downloadUpdateFile(
  input: DownloadUpdateInput,
): Promise<{ bytes: number; sha512: string }> {
  const file = selectZipFile(input.files);
  const url = resolveUpdateUrl(file.url, input.feedUrl);
  if (!file.sha512) throw new Error("更新包没有 SHA-512 校验值，已停止下载");
  const expectedSha512 = trimSha512(file.sha512);
  await mkdir(dirname(input.targetPath), { recursive: true });
  const response = await (input.fetch ?? fetch)(url, { signal: input.signal ?? null });
  if (!response.ok) {
    throw new Error(`下载失败：HTTP ${response.status}`);
  }
  const body = response.body;
  if (!body) throw new Error("下载失败：响应没有内容");
  const total =
    file.size ?? contentLength(response.headers) ?? null;
  const hash = createHash("sha512");
  const writer = createWriteStream(input.targetPath);
  // 无 error 监听时，磁盘满或文件被占用会成为主进程未捕获异常。
  let writeError: Error | undefined;
  writer.on("error", (error) => { writeError = error; });
  let received = 0;
  try {
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (writeError) throw writeError;
      hash.update(value);
      if (!writer.write(value)) await once(writer, "drain");
      received += value.byteLength;
      if (total && input.onProgress) {
        input.onProgress({
          received,
          total,
          percent: (received / total) * 100,
        });
      }
    }
    await new Promise<void>((resolve, reject) => {
      writer.end((error?: Error | null) => (error ? reject(error) : resolve()));
    });
  } catch (error) {
    writer.destroy();
    await rm(input.targetPath, { force: true });
    throw error;
  }
  const actual = hash.digest("base64");
  if (actual !== expectedSha512) {
    await rm(input.targetPath, { force: true });
    throw new Error("更新包校验失败：SHA-512 不匹配");
  }
  return { bytes: received, sha512: actual };
}

/**
 * macOS 发布分别产出 x64（文件名无架构标记）与 arm64 zip；按当前架构选择，
 * 避免 Intel Mac 装上 arm64 包后无法启动。arm64 缺包时可回退 x64（Rosetta）。
 */
export function selectZipFile(
  files: readonly UpdateFileInfo[],
  arch: string = process.arch,
): UpdateFileInfo {
  const zips = files.filter((file) => file.url.toLowerCase().endsWith(".zip"));
  if (zips.length === 0) {
    throw new Error("更新源中没有可用的 zip 更新包");
  }
  const wantArm = arch === "arm64";
  const match = zips.find((file) => isArm64Artifact(file.url) === wantArm);
  if (match) return match;
  if (wantArm) return zips[0]!;
  throw new Error("更新源中没有适用于当前 Mac 架构的 zip 更新包");
}

function isArm64Artifact(url: string): boolean {
  return /(^|[^a-z0-9])arm64([^a-z0-9]|$)/iu.test(url);
}

export function resolveUpdateUrl(fileUrl: string, feedUrl: string): string {
  if (URL.canParse(fileUrl)) return new URL(fileUrl).toString();
  try {
    const base = feedUrl.endsWith("/") ? feedUrl : `${feedUrl}/`;
    return new URL(fileUrl, base).toString();
  } catch {
    throw new Error(`更新源 URL 无效：${fileUrl}`);
  }
}

function trimSha512(value: string): string {
  const marker = "sha512=";
  return value.startsWith(marker) ? value.slice(marker.length) : value;
}

function contentLength(headers: Headers): number | null {
  const raw = headers.get("content-length");
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}
