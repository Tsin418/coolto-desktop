import type { ConnectedInboxProvider } from "../../../inbox-signals/inbox-signal-types.js";
import { MailHttpError } from "../../../inbox-signals/mail-http.js";
import { OAuthTokenError } from "./oauth-token-requests.js";

/** What went wrong in a sign-in, as the step the user can take. Unknown reasons stay as they are. */
export function mailSignInError(provider: ConnectedInboxProvider, cause: unknown): Error {
  const google = provider === "gmail";
  if (cause instanceof OAuthTokenError) {
    if (cause.code === "invalid_client" || cause.code === "unauthorized_client") {
      return new Error(google
        ? "Google 不接受这个客户端 ID 或客户端密钥，请在“更改客户端”里重新填写"
        : "Microsoft 不接受这个客户端 ID。请确认应用注册的平台是“移动和桌面应用程序”，支持的账户类型包含你的账户");
    }
    if (/client_secret/iu.test(cause.description)) {
      return new Error(google
        ? "Google 要求客户端密钥，请在“更改客户端”里填写"
        : "这个应用注册被当成网页应用。请在 Microsoft Entra 里把 http://localhost 加到“移动和桌面应用程序”平台下");
    }
    if (cause.code === "redirect_uri_mismatch") {
      return new Error("这个客户端不是桌面应用类型，请新建一个类型为“桌面应用”的客户端");
    }
  }
  if (cause instanceof MailHttpError && cause.status === 403 && google) {
    return new Error("还没有启用 Gmail API。请在 Google Cloud 控制台启用它，等几分钟后再连接");
  }
  const message = cause instanceof Error ? cause.message : "";
  if (/access_denied/u.test(message)) {
    return new Error(google
      ? "登录没有获得同意。如果 Google 显示“访问被阻止”，请把这个邮箱加入项目的测试用户，或使用创建项目的账号登录"
      : "登录没有获得同意。工作或学校账户可能需要管理员批准");
  }
  if (/authorization timed out/u.test(message)) return new Error("5 分钟内没有完成登录，请重新连接");
  if (cause instanceof TypeError && /fetch failed/u.test(message)) {
    return new Error(google ? "无法连接 Google，请检查网络或代理后重试" : "无法连接 Microsoft，请检查网络后重试");
  }
  return cause instanceof Error ? cause : new Error("邮箱连接失败");
}
