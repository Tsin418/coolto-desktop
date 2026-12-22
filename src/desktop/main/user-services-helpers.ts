import type { DesktopAuthService } from "./auth-service.js";

/** Answers a "sync now" request: this build keeps everything on this computer. */
export async function runSyncNow(
  auth: DesktopAuthService,
): Promise<{ ok: boolean; message: string }> {
  try {
    await auth.syncNow();
    return {
      ok: true,
      message: "数据都保存在这台电脑上。开源版不连接 Coolto 云，没有需要同步的内容，也不会在其他设备上出现。",
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `暂时无法确认本机数据状态：${message}` };
  }
}
