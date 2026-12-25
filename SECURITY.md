# 安全说明 / Security

[中文](#中文) | [English](#english)

## 中文

### 报告漏洞

请通过 GitHub 的私密漏洞报告提交：打开本仓库的 [Security 页面](https://github.com/JsChen766/coolto-desktop/security)，点 **Report a vulnerability**。

这个按钮只有在维护者开启后才会出现（仓库 Settings 里的 “Private vulnerability reporting”）。如果你没看到它，请开一个 Issue，只写「请开启私密漏洞报告」，**不要写漏洞细节**。

报告里最好包括：受影响的版本或提交号、操作系统、复现步骤、可能的后果。请使用虚构数据，不要附上真实的 API Key、Cookie、简历或聊天内容。

目前没有公布回复时限，也没有漏洞奖金计划。仓库只维护 `main` 这一个分支，报告前请尽量确认问题在最新的 `main` 上仍然存在。

### 范围

属于安全问题的例子：

- 不经用户批准就写入数据、点击提交或发送内容；
- 网页、JD、邮件或附件里的文字让 Agent 越过审批或站点限制；
- API Key、邮箱令牌、Cookie 或绝对路径泄露到界面、日志、模型请求或其他网站；
- 内置浏览器中的网页访问到本机文件、内网地址或应用内部接口；
- 更新、打包或安装脚本执行了不可信的代码。

不属于本仓库的：你所用的模型服务、招聘网站或邮箱服务自身的漏洞；模型写错内容（请开普通 Issue）。依赖库的漏洞请先报告给上游，如果它在 Coolto 里可以被利用，也请告诉我们。

### 应用保存什么、存在哪里

所有数据都在 Electron 用户数据目录里，位置见 [README](README.md#数据存在哪里)。

| 内容 | 位置（相对用户数据目录） | 保护方式 |
| --- | --- | --- |
| 经历、JD、简历、投递、面试、提醒 | `sync/` 下的 SQLite 数据库 | 正文用 AES-256-GCM 加密；记录编号、类型、状态和时间不加密 |
| API Key、接口地址、模型名 | `ai-provider/` | Electron `safeStorage` |
| 对话、简历草稿、原始投递文件 | `conversations/`、`resume-drafts/` 等 | Electron `safeStorage` |
| 材料库文件 | `materials/` | AES-256-GCM |
| Agent 任务和邮箱令牌 | `agent-harness/`、`agent-evidence/`、`mail-connections/` | Electron `safeStorage` |
| 邮箱授权码和发现的通知邮件文字 | `mail-connections/` | Electron `safeStorage` |
| 模型用量（次数和 token，不含内容） | `ai-usage/` | 明文 |
| 内置浏览器的 Cookie 和缓存 | Chromium 分区目录 | 打包版本加密 Cookie；从源码运行时不加密 |
| 诊断日志 | `diagnostics/` | 明文，只有动作和结果 |

`safeStorage` 的密钥由操作系统保管：Windows DPAPI、macOS 钥匙串、Linux 密钥环。Linux 上没有密钥环时，从源码运行的版本使用明文；打包版本默认拒绝保存，除非设置了 `COOLTO_ALLOW_PLAINTEXT_SAFE_STORAGE=1`。

你自己导出的文件不受应用保护。数据导出用你设置的口令加密；导出的 PDF、`.csv` 表格和 `.ics` 日历文件是普通文件，没有加密。

### 威胁模型

主要防范：

- **不可信的内容**。网页、JD、邮件和附件都可能藏有给模型的指令。对策是把写入放在模型之外：模型只能准备提案，由宿主程序在用户批准后执行；浏览器工具不能点提交按钮，也不能按回车或空格键。
- **不可信的邮件服务器和邮件**。用授权码连接邮箱时，只连 993 端口并校验证书，命令在发出前按白名单检查，只以只读方式打开收件箱；读取的大小、数量和时间有上限。邮件文字只用来认通知，写入前由用户核对。
- **不可信的网页**。界面和内置浏览器分开运行，开启沙箱和上下文隔离。内置浏览器默认拒绝网页的权限请求。抓取公开链接时只允许 HTTPS，并拒绝内网地址。
- **磁盘上的文件被拷走**。对策是上表中的加密。

不能防范：

- 以同一系统用户身份运行的恶意程序，或已经控制你电脑的人；
- 你配置的模型服务如何使用收到的内容；
- 你在审批卡片上接受了错误的内容；
- 使用 `http://` 接口地址时的网络窃听。

用户点击「检查更新」后，打包版本会从 `electron-builder.yml` 里 `publish` 指定的 GitHub Releases 获取更新，并核对文件的 SHA-512。启动时不会检查。能在那里发布版本的人可以向点击更新的用户提供代码，因此分发自己的版本时请先修改它。

## English

### Reporting a vulnerability

Please use GitHub private vulnerability reporting: open the [Security page](https://github.com/JsChen766/coolto-desktop/security) of this repository and choose **Report a vulnerability**.

The button appears only after a maintainer has turned it on ("Private vulnerability reporting" in the repository settings). If you do not see it, open an issue that says only "please enable private vulnerability reporting", **without any details of the vulnerability**.

A useful report includes the affected version or commit, your operating system, steps to reproduce and the likely impact. Use made-up data. Do not attach real API keys, cookies, resumes or chats.

No response time has been published and there is no bounty programme. `main` is the only maintained branch, so please check that the problem still exists on the latest `main` if you can.

### Scope

Examples of security issues:

- data written, a submit button clicked or content sent without the user's approval;
- text in a web page, JD, email or attachment that gets the Agent past approval or site restrictions;
- an API key, mailbox token, cookie or absolute path leaking into the interface, logs, model requests or another website;
- a page in the built-in browser reaching local files, private network addresses or internal app interfaces;
- update, packaging or install scripts running untrusted code.

Out of scope: vulnerabilities in your model provider, a job site or a mail service, and wrong text written by a model (open a normal issue for that). Report dependency vulnerabilities upstream first, and tell us too if they can be exploited in Coolto.

### What the app stores and where

Everything is in Electron's user data folder; see the [README](README.en.md#where-data-is-stored) for its location.

| Content | Place (relative to the user data folder) | Protection |
| --- | --- | --- |
| Experiences, JDs, resumes, applications, interviews, reminders | SQLite database under `sync/` | Content encrypted with AES-256-GCM; record IDs, types, status and times are not encrypted |
| API key, base URL, model name | `ai-provider/` | Electron `safeStorage` |
| Chats, resume drafts, original resume files | `conversations/`, `resume-drafts/` and others | Electron `safeStorage` |
| Material library files | `materials/` | AES-256-GCM |
| Agent tasks and mailbox tokens | `agent-harness/`, `agent-evidence/`, `mail-connections/` | Electron `safeStorage` |
| Mailbox authorization codes and the text of notices found in mail | `mail-connections/` | Electron `safeStorage` |
| Model usage (counts of requests and tokens, no content) | `ai-usage/` | Plain text |
| Cookies and cache of the built-in browser | Chromium partition folders | Cookies encrypted in packaged builds, not when running from source |
| Diagnostics log | `diagnostics/` | Plain text, actions and outcomes only |

The operating system keeps the `safeStorage` key: Windows DPAPI, macOS Keychain or the Linux keyring. On Linux without a keyring, the version run from source uses plain text. Packaged builds refuse to save unless `COOLTO_ALLOW_PLAINTEXT_SAFE_STORAGE=1` is set.

Files you export are outside the app's protection. The data export is encrypted with a passphrase you choose; exported PDFs, `.csv` tables and `.ics` calendar files are ordinary files without encryption.

### Threat model

Mainly defended against:

- **Untrusted content.** Web pages, JDs, emails and attachments may hide instructions for the model. Writes are therefore kept outside the model: it can only prepare a proposal, and the host program carries it out after the user approves. Browser tools cannot click submit buttons or press Enter or Space.
- **Untrusted mail servers and mail.** A mailbox connected with an authorization code is reached on port 993 only, with the certificate checked; every command is checked against an allow list before it is sent, and the inbox is opened read only. What is read is limited in size, number and time. Mail text is only used to recognise notices, and the user checks them before anything is written.
- **Untrusted web pages.** The interface and the built-in browser run separately with sandboxing and context isolation. The built-in browser refuses permission requests from pages by default. Fetching a public link allows HTTPS only and refuses private network addresses.
- **Files copied from the disk.** The encryption in the table above covers this.

Not defended against:

- malicious software running as the same system user, or someone who already controls your computer;
- what your chosen model provider does with the content it receives;
- wrong content that you accept on an approval card;
- eavesdropping when the base URL uses `http://`.

After the user clicks "Check for updates", packaged builds fetch updates from the GitHub Releases named under `publish` in `electron-builder.yml` and check the SHA-512 of the file. Nothing is checked at startup. Whoever can publish releases there can offer code to users who update, so change it before you distribute your own version.
