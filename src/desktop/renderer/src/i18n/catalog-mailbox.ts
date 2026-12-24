/** Connecting a mailbox with an authorization code, and the notices found in it. */
export const mailboxMessages: Record<string, string> = {
  // Connecting
  "连接邮箱": "Connect a mailbox",
  "再连接一个邮箱": "Connect another mailbox",
  "更换授权码": "Enter a new code",
  "自动发现面试、笔试、结果和 Offer 通知，放进「今天」等你核对。":
    "Finds messages about interviews, tests, results and offers, and lists them under Today for you to check.",
  "已连接 {address}。正在看最近 14 天的邮件，发现的通知会出现在「今天」。":
    "Connected to {address}. Coolto is reading the mail of the last 14 days. What it finds appears under Today.",
  "邮箱地址": "Email address",
  "邮箱服务": "Mail service",
  "选择邮箱服务": "Choose the mail service",
  "{code}怎么拿": "How to get the {code}",
  "邮箱的 IMAP 服务器": "IMAP server",
  "粘贴到这里": "Paste it here",
  "粘贴到这里，不是邮箱的登录密码": "Paste it here. It is not your login password",
  "Coolto 只读取，不会改动、标记或发送邮件。邮件内容留在这台电脑，不会自动发给 AI 模型；授权码加密保存在本机。":
    "Coolto only reads. It never changes, marks or sends mail. The mail stays on this computer and is never sent to an AI model on its own. The code is stored encrypted on this computer.",
  "Outlook、Hotmail 等微软邮箱已经不支持用密码连接，Coolto 连不上。收到通知后请用「粘贴通知」：在「今天」或「投递与面试」里点它，把邮件内容贴进去。":
    "Outlook, Hotmail and other Microsoft mailboxes no longer allow signing in with a password, so Coolto cannot connect. When a message arrives, use Paste a message under Today or Applications and paste the mail.",
  // Services
  "QQ 邮箱": "QQ Mail",
  "网易 163 邮箱": "NetEase 163 Mail",
  "网易 126 邮箱": "NetEase 126 Mail",
  "新浪邮箱": "Sina Mail",
  "腾讯企业邮箱": "Tencent Exmail (work)",
  "阿里邮箱": "Alibaba Mail",
  "iCloud 邮箱": "iCloud Mail",
  "其他邮箱": "Another service",
  "授权码": "authorization code",
  "客户端专用密码": "client password",
  "三方客户端安全密码": "third-party client password",
  "应用专用密码": "app password",
  "App 专用密码": "app-specific password",
  "授权码或密码": "authorization code or password",
  // How to get the code
  "用电脑浏览器登录 QQ 邮箱，点右上角头像，依次进入「设置」「账号与安全」「安全设置」。":
    "Sign in to QQ Mail in a browser on your computer. Click your picture at the top right, then open Settings, Account and security, Security settings.",
  "开启 POP3/IMAP/SMTP 服务，按提示完成验证。": "Turn on the POP3/IMAP/SMTP service and complete the verification.",
  "点「生成授权码」，把 16 位授权码填到下面。": "Click Generate authorization code and enter the 16 characters below.",
  "改了 QQ 密码后，授权码会失效，需要重新生成。": "After you change your QQ password, the code stops working and you need a new one.",
  "查看官方说明": "Read the official instructions",
  "登录网页版邮箱，点上方的「设置」，进入「POP3/SMTP/IMAP」。": "Sign in to the mail website, click Settings at the top and open POP3/SMTP/IMAP.",
  "开启 IMAP 服务，按提示用手机验证。": "Turn on IMAP and verify with your phone.",
  "把弹出的授权码填到下面，它只显示一次。": "Enter the authorization code below. It is shown only once.",
  "登录网页版邮箱，在「设置」里找到「客户端pop/imap/smtp」。": "Sign in to the mail website and find the client pop/imap/smtp page in Settings.",
  "开启 IMAP 服务和授权码，按提示用手机验证。": "Turn on IMAP and the authorization code, and verify with your phone.",
  "把 16 位授权码填到下面，它只显示一次。": "Enter the 16 characters below. They are shown only once.",
  "登录网页版邮箱，在「设置」的「收发信设置」里开启 IMAP/SMTP 服务。选不了时，请找公司管理员。":
    "Sign in to the mail website. In Settings, under sending and receiving, turn on IMAP/SMTP. If you cannot, ask your administrator.",
  "在「设置」的「客户端设置」或「邮箱绑定」里生成客户端专用密码，填到下面。":
    "In Settings, under client settings or mailbox binding, generate a client password and enter it below.",
  "公司邮箱需要管理员先允许使用第三方客户端。": "For a work mailbox, the administrator must first allow third-party clients.",
  "登录网页版邮箱，从右上角「设置」进入「查看更多设置」「账户与安全」「账户安全」，打开「三方客户端安全密码」。":
    "Sign in to the mail website. From Settings at the top right, open More settings, Account and security, Account security, and turn on the third-party client password.",
  "点「生成新密码」，用手机验证后填到下面，它只显示一次。": "Click Generate new password, verify with your phone and enter it below. It is shown only once.",
  "先在 Google 账号里开启两步验证。": "First turn on 2-Step Verification for your Google Account.",
  "打开应用专用密码页面，新建一个，把 16 位密码填到下面。": "Open the app passwords page, create one and enter the 16 characters below.",
  "有些公司或学校的账号不提供应用专用密码。所在的网络要能直接访问 Google。":
    "Some work or school accounts do not offer app passwords. Your network must be able to reach Google directly.",
  "打开应用专用密码页面": "Open the app passwords page",
  "使用 iCloud 邮箱，要先给 Apple 账户开启双重认证。": "Two-factor authentication must be on for your Apple Account.",
  "打开 Apple 账户的网页，在「登录与安全」里给邮箱新建一个「App 专用密码」，填到下面。":
    "Sign in on the Apple Account website, create an app-specific password under Sign-In and Security, and enter it below.",
  "打开 Apple 网页": "Open the Apple website",
  "在网页版邮箱的设置里开启 IMAP。": "Turn on IMAP in the settings of the mail website.",
  "邮箱提供授权码或客户端专用密码时，填那个；没有时才填登录密码。":
    "If the service offers an authorization code or an app password, use that. Use your login password only if it does not.",
  "在邮箱的帮助页里找到 IMAP 服务器地址。": "Find the address of the IMAP server on the help pages of the service.",
  // Why it did not work
  "邮箱地址不完整，请检查。": "The email address is not complete. Check it.",
  "授权码里有不能用的字符，请重新复制。": "The code contains characters that cannot be used. Copy it again.",
  "请填写邮箱的 IMAP 服务器，例如 imap.example.com。": "Enter the IMAP server of the mailbox, for example imap.example.com.",
  "邮箱没有接受。请确认已经开启 IMAP，填的是上面说的授权码而不是登录密码，地址也没有写错。":
    "The mail server refused. Check that IMAP is on, that you entered the code described above and not your login password, and that the address is right.",
  "邮箱没有接受。填的像是登录密码，请按上面的步骤拿到授权码再填。":
    "The mail server refused. This looks like your login password. Follow the steps above to get the code.",
  "这个邮箱不接受登录密码。请按上面的步骤拿到授权码再填。": "This mailbox does not accept the login password. Follow the steps above to get the code.",
  "这个邮箱还没有开启 IMAP。请按上面的步骤开启，再连接一次。": "IMAP is not turned on for this mailbox. Follow the steps above, then connect again.",
  "邮箱认为这次登录不安全，没有放行。请在网页版确认已经开启 IMAP，过一会儿再试。":
    "The mail service found this sign-in unsafe and refused it. Check on its website that IMAP is on, and try again later.",
  "登录太频繁，邮箱暂时不让连接。请过一会儿再试。": "Too many sign-ins. The mail service has paused them. Try again later.",
  "邮箱服务器现在忙，请稍后再试。": "The mail server is busy. Try again later.",
  "连不上邮箱服务器。请检查网络；公司网络或代理有时会挡住收信用的 993 端口。":
    "The mail server cannot be reached. Check your network. Company networks and proxies sometimes block port 993, which mail needs.",
  "邮箱服务器的证书核对不上，为了安全没有连接。公司网络或杀毒软件检查加密连接时会这样。":
    "The certificate of the mail server could not be verified, so Coolto did not connect. This happens when a company network or antivirus software inspects encrypted connections.",
  "这个邮箱不能以只读方式打开，所以没有连接。": "This mailbox cannot be opened read-only, so it was not connected.",
  "邮箱服务器的回应不正常，没有继续。请稍后再试。": "The mail server sent an unusual answer. Try again later.",
  "邮箱服务器的回应看不懂，没有继续。请检查服务器地址，或稍后再试。": "The answer of the mail server was not understood. Check the server address or try again later.",
  "授权码不管用了，可能是改过密码，或关掉了 IMAP": "the code no longer works. The password may have changed, or IMAP was turned off",
  "邮箱要求换成授权码": "the service asks for an authorization code",
  "邮箱的 IMAP 被关掉了": "IMAP was turned off",
  "邮箱认为登录不安全，没有放行": "the service found the sign-in unsafe and refused it",
  "邮箱说登录太频繁，过一会儿自动再试": "too many sign-ins, will try again later",
  "邮箱服务器忙，过一会儿自动再试": "the server is busy, will try again later",
  "没连上邮箱，过一会儿自动再试": "could not connect, will try again later",
  "邮箱服务器的证书核对不上，过一会儿自动再试": "the server certificate could not be verified, will try again later",
  "邮箱不能以只读方式打开": "the mailbox cannot be opened read-only",
  "邮箱回应不正常，过一会儿自动再试": "the server sent an unusual answer, will try again later",
  "邮箱设置无效": "The mailbox settings are not valid",
  // Settings
  "连接邮箱，自动发现通知": "Connect a mailbox to find messages automatically",
  "支持用授权码连接 QQ、163、126、企业邮箱、Gmail 等。Coolto 大约每 20 分钟看一次新邮件，只读取，不改动也不发送；内容留在这台电脑，不会自动发给 AI 模型。发现的通知放在「今天」，你核对后才写入。":
    "Works with an authorization code for QQ, 163, 126, work mailboxes, Gmail and others. Coolto looks for new mail about every 20 minutes. It only reads and never changes or sends anything. The mail stays on this computer and is never sent to an AI model on its own. What it finds is listed under Today, and nothing is saved before you check it.",
  "正在看新邮件…": "Looking for new mail…",
  "{time} 看过": "checked {time}",
  "还没有看过": "not checked yet",
  "现在看一下": "Check now",
  "再试一次": "Try again",
  "同时删除保存的授权码和从这个邮箱发现的通知": "Also deletes the saved code and everything found in this mailbox",
  "发现通知时弹出系统提醒": "Show a system notification when something is found",
  "高级：让助手读取邮箱": "Advanced: let the assistant read a mailbox",
  "上面的方式不够用时再用。助手读邮件时，内容会发给你设置的 AI 接口。只读取，不会发送、删除或修改。":
    "For when the ways above are not enough. When the assistant reads mail, the text goes to the AI provider you set up. It only reads, and never sends, deletes or changes mail.",
  // Under "Today"
  "邮箱里发现的通知": "Found in your mailbox",
  "可能是面试通知": "Possible interview invitation",
  "可能是面试改期": "Possible interview change",
  "可能是面试取消": "Possible interview cancellation",
  "可能是笔试通知": "Possible test invitation",
  "可能是 Offer": "Possible offer",
  "可能是没通过的通知": "Possible rejection",
  "{news}：{about}": "{news}: {about}",
  "{news}：{about}，{time}": "{news}: {about}, {time}",
  "{news}：{about}，{time} 前": "{news}: {about}, by {time}",
  "有些内容没读懂，请看原文": "Some of it was not clear, see the mail",
  "{time} 收到": "received {time}",
  "核对": "Check",
  "不是通知": "Not relevant",
  "{address} 读不了：{reason}": "{address} cannot be read: {reason}",
  "去处理": "Fix it",
  "邮箱 {time} 看过，没有要核对的通知": "Mailbox checked {time}, nothing to review",
  "连接邮箱后，面试和笔试通知会自动出现在这里。": "Connect a mailbox and messages about interviews and tests appear here.",
  "不再显示": "Do not show again",
  // The dialog that checks a notice
  "核对通知": "Check a message",
  "这封邮件来自你连接的邮箱。请对照原文核对，保存后才会写入。": "This mail is from your connected mailbox. Compare it with the text below. Nothing is saved until you press Save.",
  "通知多从邮件来？连接邮箱，自动发现": "Mostly get these by email? Connect your mailbox",
  "这条通知已经处理过了": "This message has already been dealt with",
  "以前连接的邮箱读不出来了（换了系统账户或密钥丢失时会这样），请重新连接。原来的设置文件会留底，不会被覆盖。":
    "The mailboxes you connected before can no longer be read (this happens after a change of system account or a lost key). Connect them again. The old settings file is kept and is not overwritten.",
  "以前连接的邮箱读不出来了，请重新连接。": "The mailboxes you connected before can no longer be read. Connect them again.",
  "以前直接连接的 Gmail 或 Outlook 读不出来了，请重新连接。原来的设置文件会留底，不会被覆盖。":
    "The Gmail or Outlook connection made before can no longer be read. Connect it again. The old settings file is kept and is not overwritten.",
};
