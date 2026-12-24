import type { MailServiceId, MailboxProblem } from "@desktop/types";

export interface MailboxGuide {
  name: string;
  /** What the service calls the code. */
  codeName: string;
  steps: readonly string[];
  note?: string;
  link?: { label: string; url: string };
}

/** After the help pages of the services, December 2026. Where a page was not clear, the step says less. */
export const MAILBOX_GUIDES: Record<MailServiceId, MailboxGuide> = {
  qq: {
    name: "QQ 邮箱", codeName: "授权码",
    steps: [
      "用电脑浏览器登录 QQ 邮箱，点右上角头像，依次进入「设置」「账号与安全」「安全设置」。",
      "开启 POP3/IMAP/SMTP 服务，按提示完成验证。",
      "点「生成授权码」，把 16 位授权码填到下面。",
    ],
    note: "改了 QQ 密码后，授权码会失效，需要重新生成。",
    link: { label: "查看官方说明", url: "https://help.mail.qq.com/detail/106/985" },
  },
  netease163: {
    name: "网易 163 邮箱", codeName: "授权码",
    steps: [
      "登录网页版邮箱，点上方的「设置」，进入「POP3/SMTP/IMAP」。",
      "开启 IMAP 服务，按提示用手机验证。",
      "把弹出的授权码填到下面，它只显示一次。",
    ],
  },
  netease126: {
    name: "网易 126 邮箱", codeName: "授权码",
    steps: [
      "登录网页版邮箱，点上方的「设置」，进入「POP3/SMTP/IMAP」。",
      "开启 IMAP 服务，按提示用手机验证。",
      "把弹出的授权码填到下面，它只显示一次。",
    ],
  },
  sina: {
    name: "新浪邮箱", codeName: "授权码",
    steps: [
      "登录网页版邮箱，在「设置」里找到「客户端pop/imap/smtp」。",
      "开启 IMAP 服务和授权码，按提示用手机验证。",
      "把 16 位授权码填到下面，它只显示一次。",
    ],
  },
  exmail: {
    name: "腾讯企业邮箱", codeName: "客户端专用密码",
    steps: [
      "登录网页版邮箱，在「设置」的「收发信设置」里开启 IMAP/SMTP 服务。选不了时，请找公司管理员。",
      "在「设置」的「客户端设置」或「邮箱绑定」里生成客户端专用密码，填到下面。",
    ],
  },
  aliyun: {
    name: "阿里邮箱", codeName: "三方客户端安全密码",
    steps: [
      "公司邮箱需要管理员先允许使用第三方客户端。",
      "登录网页版邮箱，从右上角「设置」进入「查看更多设置」「账户与安全」「账户安全」，打开「三方客户端安全密码」。",
      "点「生成新密码」，用手机验证后填到下面，它只显示一次。",
    ],
  },
  gmail: {
    name: "Gmail", codeName: "应用专用密码",
    steps: [
      "先在 Google 账号里开启两步验证。",
      "打开应用专用密码页面，新建一个，把 16 位密码填到下面。",
    ],
    note: "有些公司或学校的账号不提供应用专用密码。所在的网络要能直接访问 Google。",
    link: { label: "打开应用专用密码页面", url: "https://myaccount.google.com/apppasswords" },
  },
  icloud: {
    name: "iCloud 邮箱", codeName: "App 专用密码",
    steps: [
      "使用 iCloud 邮箱，要先给 Apple 账户开启双重认证。",
      "打开 Apple 账户的网页，在「登录与安全」里给邮箱新建一个「App 专用密码」，填到下面。",
    ],
    link: { label: "打开 Apple 网页", url: "https://account.apple.com" },
  },
  other: {
    name: "其他邮箱", codeName: "授权码或密码",
    steps: [
      "在网页版邮箱的设置里开启 IMAP。",
      "邮箱提供授权码或客户端专用密码时，填那个；没有时才填登录密码。",
      "在邮箱的帮助页里找到 IMAP 服务器地址。",
    ],
  },
};

export const MAILBOX_SERVICES = Object.keys(MAILBOX_GUIDES) as MailServiceId[];

export const OUTLOOK_NOTE = "Outlook、Hotmail 等微软邮箱已经不支持用密码连接，Coolto 连不上。收到通知后请用「粘贴通知」：在「今天」或「投递与面试」里点它，把邮件内容贴进去。";

/** Why connecting did not work, and what to do about it. */
export const CONNECT_PROBLEMS: Record<MailboxProblem | "address" | "outlook" | "code" | "host", string> = {
  address: "邮箱地址不完整，请检查。",
  outlook: OUTLOOK_NOTE,
  code: "授权码里有不能用的字符，请重新复制。",
  host: "请填写邮箱的 IMAP 服务器，例如 imap.example.com。",
  rejected: "邮箱没有接受。请确认已经开启 IMAP，填的是上面说的授权码而不是登录密码，地址也没有写错。",
  code_needed: "这个邮箱不接受登录密码。请按上面的步骤拿到授权码再填。",
  imap_off: "这个邮箱还没有开启 IMAP。请按上面的步骤开启，再连接一次。",
  unsafe: "邮箱认为这次登录不安全，没有放行。请在网页版确认已经开启 IMAP，过一会儿再试。",
  limited: "登录太频繁，邮箱暂时不让连接。请过一会儿再试。",
  busy: "邮箱服务器现在忙，请稍后再试。",
  network: "连不上邮箱服务器。请检查网络；公司网络或代理有时会挡住收信用的 993 端口。",
  certificate: "邮箱服务器的证书核对不上，为了安全没有连接。公司网络或杀毒软件检查加密连接时会这样。",
  not_read_only: "这个邮箱不能以只读方式打开，所以没有连接。",
  too_large: "邮箱服务器的回应不正常，没有继续。请稍后再试。",
  unexpected: "邮箱服务器的回应看不懂，没有继续。请检查服务器地址，或稍后再试。",
};
export const LOOKS_LIKE_PASSWORD = "邮箱没有接受。填的像是登录密码，请按上面的步骤拿到授权码再填。";

/** The same for a mailbox that was connected before. */
export const LOOK_PROBLEMS: Record<MailboxProblem, string> = {
  rejected: "授权码不管用了，可能是改过密码，或关掉了 IMAP",
  code_needed: "邮箱要求换成授权码",
  imap_off: "邮箱的 IMAP 被关掉了",
  unsafe: "邮箱认为登录不安全，没有放行",
  limited: "邮箱说登录太频繁，过一会儿自动再试",
  busy: "邮箱服务器忙，过一会儿自动再试",
  network: "没连上邮箱，过一会儿自动再试",
  certificate: "邮箱服务器的证书核对不上，过一会儿自动再试",
  not_read_only: "邮箱不能以只读方式打开",
  too_large: "邮箱回应不正常，过一会儿自动再试",
  unexpected: "邮箱回应不正常，过一会儿自动再试",
};
