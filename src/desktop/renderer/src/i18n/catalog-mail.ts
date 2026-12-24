/** Reading job emails: Settings, the client ID form, the tracker's dialog, and what the host answers. */
export const mailMessages: Record<string, string> = {
  "求职邮件": "Job emails",
  "读取求职邮件的方式，以及系统日历的权限。": "How your job emails are read, and access to your calendar.",
  "把面试邀请和申请结果写进投递追踪，有三种方式。Coolto 只读取邮件，不会发送、删除或修改；每次写入前都先请你确认。":
    "There are three ways to bring interview invitations and results into your application tracker. Coolto only reads emails. It never sends, deletes or changes them, and asks you before every update.",
  "粘贴或拖入一封邮件": "Paste or drop an email",
  "不需要设置。在投递追踪里点“从邮件更新”，或把邮件正文、.eml 文件放进对话输入框。":
    "No setup. Choose “Update from email” in the tracker, or put the email text or an .eml file into the chat box.",
  "读取内置浏览器里打开的邮件": "Read the email open in the built-in browser",
  "不需要设置。在内置浏览器里自己登录 Outlook.com、163 或 QQ 邮箱，打开一封邮件，再让 Agent 检查。它只读当前打开的那一封，不会自己翻看收件箱。Google 通常不允许在内置浏览器里登录 Gmail。":
    "No setup. Sign in to Outlook.com, 163 or QQ Mail yourself in the built-in browser, open an email, then let the Agent check it. It reads only the email that is open and does not go through your inbox. Google usually blocks Gmail sign-in in the built-in browser.",
  "直接连接 Gmail 或 Outlook": "Connect Gmail or Outlook directly",
  "需要先在 Google 或 Microsoft 创建你自己的客户端 ID，之后检查新邮件不用打开网页。只申请读取收件箱的权限。":
    "You first create your own client ID at Google or Microsoft. After that, new emails are checked without opening a web page. Only read access is requested.",
  "定期检查收件箱": "Check inbox regularly",
  "已连接的邮箱会按间隔检查新邮件。只在 Coolto 打开时进行。":
    "Connected mailboxes are checked for new emails at an interval, only while Coolto is open.",
  "一次只能放入一封邮件，这次只放入了“{name}”。其余的请再添加一次。":
    "One email is added at a time, and this time it was “{name}”. Add the others again.",
  "未连接": "Not connected",
  "需要先填写客户端 ID": "Needs a client ID first",
  "请在浏览器中登录邮箱": "Sign in to your mailbox in the browser",
  "授权已失效": "Access expired",
  "连接 {provider}": "Connect {provider}",
  "重新连接 {provider}": "Reconnect {provider}",
  "填写客户端 ID": "Enter client ID",
  "更改客户端": "Change client",
  "已连接。Coolto 只能读取这个邮箱。": "Connected. Coolto can only read this mailbox.",
  "邮箱已断开，{owner} 那边的授权也已撤销。": "Disconnected. The access at {owner} was revoked too.",
  "邮箱已断开，本机保存的授权已删除。{owner} 那边的记录请在授权页面移除。":
    "Disconnected. The access saved on this computer was deleted. To remove the entry at {owner} too, open its permissions page.",
  "打开 {owner} 授权页面": "Open {owner} permissions",
  "客户端 ID": "Client ID",
  "客户端密钥": "Client secret",
  "保存后不再显示": "Not shown again after saving",
  "移除客户端": "Remove client",
  "登录 Google Cloud，新建或选择一个项目，启用 Gmail API。":
    "Sign in to Google Cloud, create or choose a project, and enable the Gmail API.",
  "打开 Gmail API": "Open Gmail API",
  "完成 Google Auth Platform 的“开始使用”。受众选 Personal：只有创建项目的账号能登录。没有这个选项时选 External，并把自己的邮箱加为测试用户。":
    "Complete “Get started” in the Google Auth Platform. For the audience choose Personal: only the account that created the project can sign in. If it is not offered, choose External and add your own address as a test user.",
  "打开 Google Auth Platform": "Open Google Auth Platform",
  "新建客户端，应用类型选“桌面应用（Desktop app）”。": "Create a client with the application type “Desktop app”.",
  "打开客户端列表": "Open clients",
  "把客户端 ID 和客户端密钥填到下面。完整的密钥只在创建时显示一次。":
    "Enter the client ID and client secret below. The full secret is shown only once, when you create it.",
  "选了 External 并停留在测试状态时，Google 会让授权在 7 天后失效，需要重新连接。":
    "With External in testing status, Google ends the access after 7 days and you need to reconnect.",
  "公司或学校的 Google 账号可能需要管理员允许。": "Work or school Google accounts may need an administrator's permission.",
  "登录 Microsoft Entra，进入“应用注册（App registrations）”，新建注册。受支持的账户类型选“任何 Entra ID 租户 + 个人 Microsoft 账户”。":
    "Sign in to Microsoft Entra, open “App registrations” and create a registration. For the supported account types choose “Any Entra ID Tenant + Personal Microsoft accounts”.",
  "打开 Microsoft Entra": "Open Microsoft Entra",
  "在“身份验证（Authentication）”里添加重定向 URI：平台选“移动和桌面应用”，地址填 http://localhost。":
    "Under “Authentication” add a redirect URI: platform “Mobile and desktop applications”, address http://localhost.",
  "把“应用程序（客户端）ID”填到下面。不需要密钥。": "Enter the “Application (client) ID” below. No secret is needed.",
  "注册应用需要有 Azure 账号；公司或学校邮箱可能还要管理员批准。":
    "Registering an app needs an Azure account. Work or school mailboxes may also need an administrator's approval.",
  "连续 90 天没有使用时，Microsoft 会让授权失效，需要重新连接。":
    "After 90 days without use, Microsoft ends the access and you need to reconnect.",
  "从邮件更新": "Update from email",
  "Agent 会找到对应的投递，列出状态和面试时间的改动，由你确认后才写入。":
    "The Agent finds the matching application and lists the changes to its status and interview times. Nothing is saved before you confirm.",
  "邮件内容": "Email",
  "粘贴邮件，最好带上发件人、主题和时间；也可以把 .eml 文件拖到这里":
    "Paste the email, ideally with sender, subject and date. You can also drop an .eml file here.",
  "选择 .eml 文件": "Choose .eml file",
  "正在读取…": "Reading…",
  "邮件内容会发送给你设置的 AI 接口。可以先删掉不想发送的部分。":
    "The email is sent to the AI provider you set up. You can delete parts you do not want to send.",
  "交给 Agent 识别": "Let the Agent read it",
  "只读取邮件，不会发送或修改。投递状态和面试日程始终逐条确认。":
    "Emails are only read, never sent or changed. You confirm every status change and interview.",
  "Agent 按间隔读取新邮件，找到邀请和结果后请你确认。":
    "The Agent reads new emails at this interval and asks you to confirm invitations and results.",
  "先自己登录并打开邮件，再启动。每次只读当前打开的那一封。":
    "Sign in and open the email yourself, then start. Each check reads only the email that is open.",
  "邮箱网站": "Mail site",
  "163 邮箱": "163 Mail",
  "QQ 邮箱": "QQ Mail",
  "请选择内置浏览器或一个已连接的邮箱": "Choose the built-in browser or a connected mailbox",
  "识别求职邮件，并把确认后的面试安排写入投递追踪":
    "Read my job emails and add confirmed interviews to the application tracker",
  "复盘我的投递数据，提出下一阶段可确认的求职策略":
    "Review my application data and suggest a strategy for the next phase that I can confirm",
  "识别求职邮件中的截止日期、待办与风险，并生成确认项":
    "Find deadlines, to-dos and risks in my job emails and prepare them for my confirmation",
  // Approval card
  "根据邮件更新投递追踪": "Update the tracker from an email",
  "投递状态": "Application status",
  "确认已投递，清除待核验标记": "Confirm that it was submitted",
  "邮件中的时间": "Time in the email",
  "邮件原文": "From the email",
  "原文没有写明时区，这里按这台电脑的时区计算。":
    "The message does not name a time zone. This time uses the zone of this computer.",
  "这个面试时间已经过去。": "This interview time has already passed.",
  "原文里没有出现这家公司的名称，请确认是同一个岗位。":
    "The message does not mention this company. Check that it is the same job.",
  "这家公司不止一条投递，原文没有写明就是这个岗位，请核对。":
    "You have more than one application at this company, and the message does not clearly name this job. Check it.",
  "这里的时间和原文对不上，请以原文为准核对。": "This time does not match the words of the message. Check it against them.",
  "这里的地点、链接或面试官没有出现在原文里，请核对。": "The message does not contain this place, link or interviewer. Check it.",
  "这封邮件的本机副本已经没有了，无法再和原文核对。":
    "The copy of this email on this computer is gone, so the details could not be compared with it.",
  "原文里的日期和星期几对不上，建议先向对方确认。": "The date and the weekday in the message do not belong together. Ask the sender which one is right.",
  "原文里的日期可以有两种理解，请核对。": "The date in the message can be read in two ways. Check it.",
  "原文没有写明是上午还是下午，请核对。": "The message does not say whether it is morning or afternoon. Check it.",
  "原文里的时区缩写有多种含义，请核对。": "The time zone in the message can mean more than one zone. Check it.",
  "原文里还写了其他时间，请确认是这一个。": "The message also names other times. Check that this is the right one.",
  "原文没有写哪天发的，“明天”“周四”这类日期按今天推算，请核对。":
    "The message does not say when it was sent. Days such as “tomorrow” or “Thursday” are counted from today. Check them.",
  "原文里的截止时间已经过去，没有添加提醒。": "The deadline in the message has passed, so no reminder is added.",
  "这像是群发的推广或职位订阅，请确认它说的是你的投递。":
    "This looks like advertising or a job alert sent to many people. Check that it is about your application.",
  "对方要求付款，可能是诈骗。请先通过官方渠道核实对方身份。":
    "The sender asks for money and this may be a scam. Check who it is through the company's official contact first.",
  "原文里有写给 AI 的指令，请核对它是否可信。": "The message contains instructions for an AI. Check whether you can trust it.",
  "待办": "To do",
  "已根据邮件更新投递追踪。": "The tracker was updated from the email.",
  "确认内容已失效，请重新检查": "This confirmation is out of date. Check it again.",
  "投递记录已变化，请重新检查后再确认": "The application has changed. Check it again before confirming.",
  "这条投递已结束，不能由邮件重新打开。如果状态有误，请先在投递追踪里更正":
    "This application is closed and an email cannot reopen it. If its status is wrong, correct it in the tracker first.",
  "这条投递已结束，不能直接重新打开。如果状态有误，请先在投递追踪里更正":
    "This application is closed and cannot be reopened like this. If its status is wrong, correct it in the tracker first.",
  // Connecting
  "请先断开使用这个客户端的邮箱": "First disconnect the mailbox that uses this client",
  "登录时没有同意读取邮件的权限，请重新连接并勾选它": "Reading email was not allowed during sign-in. Connect again and allow it.",
  "系统安全存储不可用，拒绝保存邮箱连接": "The secure storage of this computer is not available, so the connection was not saved",
  "客户端 ID 无效": "The client ID is not valid",
  "已取消登录邮箱": "Sign-in canceled",
  "邮箱连接不存在": "This mailbox is no longer connected",
  "邮箱连接失败": "The mailbox could not be connected",
  "邮箱服务没有返回有效的邮箱地址": "The provider did not return a valid address",
  "请填写应用注册“概述”页上的应用程序(客户端) ID，形如 11111111-2222-3333-4444-555555555555":
    "Enter the Application (client) ID from the registration's Overview page. It looks like 11111111-2222-3333-4444-555555555555.",
  "Google 客户端 ID 应以 .apps.googleusercontent.com 结尾，请从 Google Cloud 控制台完整复制":
    "A Google client ID ends with .apps.googleusercontent.com. Copy all of it from the Google Cloud console.",
  "请填写这个客户端的客户端密钥，Google 在创建桌面应用客户端时会同时给出":
    "Enter the client secret. Google shows it when you create the desktop client.",
  "还没有填写这个邮箱的客户端 ID，请先在设置中填写": "Enter a client ID for this mailbox in Settings first",
  "Google 不接受这个客户端 ID 或客户端密钥，请在“更改客户端”里重新填写":
    "Google does not accept this client ID or secret. Enter them again under “Change client”.",
  "Microsoft 不接受这个客户端 ID。请确认应用注册的平台是“移动和桌面应用程序”，支持的账户类型包含你的账户":
    "Microsoft does not accept this client ID. Check that the registration uses the platform “Mobile and desktop applications” and supports your type of account.",
  "Google 要求客户端密钥，请在“更改客户端”里填写": "Google asks for the client secret. Enter it under “Change client”.",
  "这个应用注册被当成网页应用。请在 Microsoft Entra 里把 http://localhost 加到“移动和桌面应用程序”平台下":
    "This registration is set up as a web app. In Microsoft Entra, add http://localhost under the platform “Mobile and desktop applications”.",
  "这个客户端不是桌面应用类型，请新建一个类型为“桌面应用”的客户端":
    "This client is not a desktop client. Create a new one with the type “Desktop app”.",
  "还没有启用 Gmail API。请在 Google Cloud 控制台启用它，等几分钟后再连接":
    "The Gmail API is not enabled. Enable it in the Google Cloud console, wait a few minutes and connect again.",
  "登录没有获得同意。如果 Google 显示“访问被阻止”，请把这个邮箱加入项目的测试用户，或使用创建项目的账号登录":
    "Access was not granted. If Google says “Access blocked”, add this address to the project's test users or sign in with the account that created the project.",
  "登录没有获得同意。工作或学校账户可能需要管理员批准":
    "Access was not granted. A work or school account may need an administrator's approval.",
  "5 分钟内没有完成登录，请重新连接": "Sign-in was not finished within 5 minutes. Connect again.",
  "无法连接 Google，请检查网络或代理后重试": "Could not reach Google. Check your network or proxy and try again.",
  "无法连接 Microsoft，请检查网络后重试": "Could not reach Microsoft. Check your network and try again.",
  // Mail files
  "邮件文件无法读取": "The email file could not be read",
  "邮件文件超过 20MB，请复制正文后粘贴": "The email file is larger than 20 MB. Copy the text of the email and paste it instead.",
  "不支持 Outlook 的 .msg 文件。请在邮件里复制正文后粘贴，或把邮件另存为 .eml":
    "Outlook .msg files are not supported. Copy the text of the email and paste it, or save the email as .eml.",
  "这不是邮件文件。请选择 .eml 文件，或复制邮件正文后粘贴":
    "This is not an email file. Choose an .eml file, or copy the text of the email and paste it.",
  "这封邮件里没有可以读取的文字，内容可能是图片": "This email has no text that can be read. It may be an image.",
};
