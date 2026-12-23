import type { AppUpdateState } from "../../../shared/types.js";

export interface UpdateText {
  label: string;
  values: Record<string, string | number>;
}

export interface UpdateStep extends UpdateText {
  /** What a click does; nothing while a step is running. */
  action?: "check" | "download" | "install";
}

/** One button carries the user through check, download and install, one click each. */
export function nextUpdateStep(state: AppUpdateState): UpdateStep {
  const version = state.updateVersion ?? "?";
  switch (state.phase) {
    case "checking":
      return { label: "正在检查更新…", values: {} };
    case "available":
      return { action: "download", label: "下载 v{version}", values: { version } };
    case "downloading":
      return { label: "正在下载 v{version}… {percent}%", values: { version, percent: state.percent ?? 0 } };
    case "downloaded":
      return { action: "install", label: "退出并安装 v{version}", values: { version } };
    case "installing":
      return { label: "正在更新…", values: {} };
    case "error":
      // A wrong checksum may come from the release itself: ask for it again, not just the file.
      return state.errorStage === "install" && state.updateVersion && state.problem !== "checksum"
        ? { action: "download", label: "重新下载 v{version}", values: { version } }
        : { action: "check", label: "重新检查更新", values: {} };
    default:
      return { action: "check", label: "检查更新 v{version}", values: { version: state.currentVersion } };
  }
}

export function updateNote(state: AppUpdateState): UpdateText | undefined {
  if (state.phase === "available") return text("有新版本");
  if (state.phase === "downloaded") return text("已下载。Coolto 会退出、安装，然后重新打开。");
  if (state.phase !== "error") return undefined;
  switch (state.problem) {
    case "offline":
      return text("无法连接 GitHub，请检查网络后重试。");
    case "refused":
      return text("GitHub 暂时拒绝了请求，请过一小时再试，或到发布页查看。");
    case "no-installer":
      return state.updateVersion
        ? { label: "v{version} 已发布，但没有适合本机系统的安装包。", values: { version: state.updateVersion } }
        : text("最新发布没有适合本机系统的安装包。");
    case "unsupported":
      return text("这个构建不能自动更新，请到发布页下载。");
    case "checksum":
      return text("下载的文件没有通过校验，已删除，请重试。");
    case "interrupted":
      return text("上次更新未完成，已恢复当前版本。");
    default:
      return state.errorStage === "install"
        ? text("更新失败，请重试，或到发布页下载。")
        : text("检查更新失败，请稍后重试。");
  }
}

function text(label: string): UpdateText {
  return { label, values: {} };
}
