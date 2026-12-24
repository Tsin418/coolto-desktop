# Coolto

**中文** | [English](README.en.md)

Coolto 是一个求职用的桌面应用。它帮你整理经历、对照岗位描述（JD）分析匹配度、生成一页简历，并记录每次投递的进展。

![Coolto 主窗口：左边是对话，用户请 Agent 针对一个岗位写简历；右边是生成的一页 A4 简历预览](docs/images/resume-chat-zh.png)

图中的人物、公司、数据和回答都是为演示编写的，不是真实内容。

- **适合谁**：正在找工作，并且愿意自己准备一个大模型接口（API）的人。不需要注册 Coolto 账号，应用本身不收费；模型费用由你和模型服务商结算。
- **留在你电脑上的**：经历、JD、简历、投递记录、材料和对话。本仓库的版本没有 Coolto 云端，不做云同步。
- **会离开你电脑的**：你让 Agent 干活时，完成任务所需的内容会发给你自己配置的模型接口。其他联网情况见[隐私与安全](#隐私与安全)。

技术上它是 Electron + Vue 3 桌面程序，加一个用 TypeScript 写的本地 Agent。代码采用 MIT 许可证。

## 快速开始

[Releases](https://github.com/JsChen766/coolto-desktop/releases) 里的版本如果附有安装包，可以直接下载安装；没有附安装包的版本要像下面这样从源码运行。

安装包没有开发者签名，第一次打开时系统会显示安全警告：

- Windows：点「更多信息」，再点「仍要运行」。
- macOS：先双击打开一次并关掉提示，再到「系统设置 → 隐私与安全性」点「仍要打开」，这个按钮大约保留一小时。更新后如果询问钥匙串权限，选「始终允许」。

需要 [Git](https://git-scm.com/) 和 [Node.js](https://nodejs.org/) 22.13 或更高版本。下面的命令在 Windows（cmd 或 PowerShell）、macOS 和 Linux 上相同：

```text
git clone https://github.com/JsChen766/coolto-desktop.git
cd coolto-desktop
npm install
npm run desktop:dev
```

窗口打开后：

1. 第一页粘贴你的 API Key，点「连接」；用本机的 Ollama、LM Studio 等，可以点检测再点一个模型。没有 Key 也可以先进去看看，以后在 **设置 → AI 接口** 里连接。详见[配置模型](#配置模型)。
2. 回到对话，把手上的简历拖进来（PDF、DOCX、TXT 或 MD）：确认一张卡，原件、个人信息和经历就一起存好了。也可以直接说你要做什么，或粘贴一段 JD 让它分析匹配度。
3. Agent 准备好要保存的内容后会弹出审批卡片，你接受后才写入。

启动不了时先检查：

| 现象 | 处理 |
| --- | --- |
| 安装或启动报语法、模块错误 | 用 `node -v` 确认版本不低于 22.13 |
| `npm install` 卡在下载 Electron | 网络问题。可以把环境变量 `ELECTRON_MIRROR` 设为你信任的镜像地址后重试 |
| 第二次启动没有新窗口 | 应用只允许一个实例，会切回已打开的窗口；关闭窗口后它可能仍在系统托盘里 |

## 主要功能

侧栏按求职的顺序排列，下面是对话历史：

- **新对话**：用自然语言交代任务。支持附件、粘贴截图、流式回复、工具执行过程和审批卡片，可以搜索以前的对话。
- **今天**：打开应用先看到这里：下一步做什么、近期的面试、等结果的投递、到期的提醒、Offer 答复期限和笔试截止，以及还没投的岗位。还没连模型、也没有任何资料时，会先停在对话页带你开始。

  ![今天页面：最上面是下一步要做的事，下面列出近期面试、到期提醒、该跟进的投递和还没投的岗位](docs/images/today-zh.png)

- **找岗位**：「搜索岗位」按岗位和城市查公开岗位，不用连模型；可以关注公司的招聘页，也可以在内置浏览器里打开招聘网站，看到合适的点「收下岗位」。「我的岗位」是你保存的岗位。每个岗位可以做匹配分析，列出匹配点、缺口和依据，也可以准备针对它的简历。

  ![匹配报告：总分 89.6，下面是技能、经验、学历和综合印象的得分，以及每个匹配点引用的经历原文](docs/images/match-report-zh.png)

- **去投递**：在一个面板里看投递要求、选怎么投和用哪份简历、写打招呼的话或邮件，再打开申请页或邮件程序。发送和提交由你自己点，投完点「我投了」记一笔。存了好几个岗位时可以「连续投递」：记完一个直接到下一个，中途关掉能继续。
- **内置浏览器**：打开申请表后点「帮我填这张表」，填好的每一项由你接受或拒绝，并列出哪些留给你填；嵌在别的网站里的表可以单独打开来填。提交和同意协议由你自己点，提交后点一下就记下这次投递。

  ![内置浏览器：招聘网页上的申请表已经填好，每一项旁边有接受和拒绝按钮，表单还没有提交](docs/images/agent-browser-zh.png)

- **投递与面试**：用看板或日历查看投递，只填公司和岗位就能记一条；记录面试、笔记、提醒和 Offer，看回复率和面试率，删错的投递 12 秒内可以撤销。面试默认提前 1 天和 1 小时提醒。收到邮件、短信或聊天消息时点「粘贴通知」，可以识别状态变化和面试时间；Offer 通知里认出的薪资、城市和答复期限，核对后一起保存。通知截图可以在本机识别成文字。

  ![深色主题的投递看板：待投、已投递、筛选沟通、面试和结果几列，卡片上有公司、岗位、面试日期和提醒](docs/images/application-board-zh.png)

- **我的资料**：「简历」「经历」「个人信息」「常用回答」「附件与材料」都在这一页。经历是可反复使用的素材，支持搜索、筛选、归档和恢复，可以对比并还原以前的版本，同一段经历可以用在多份简历里。附件与材料在本机保存 PDF、DOCX、TXT、MD、PNG、JPG 文件，图片用本机的中英文 OCR 识别文字。

  ![我的经历：左边按时间排列工作、项目和教育经历，右边是选中经历的时间、组织、标签和正文](docs/images/experience-library-zh.png)

- **后台任务**：让 Agent 自己去做一件事：按你的要求在某家公司公开的招聘页上找岗位，或定期检查收件箱里的面试通知。开始前会写明它会做什么、不会做什么、什么时候停。找到的岗位可以逐个「存为岗位」「去投递」或「不感兴趣」。任务可以随时暂停或停止，只在应用打开时运行。有任务在运行或等你确认时，侧栏底部会出现一行提示；平时从 **设置 → 通用** 进入。

**简历**可以是通用版，也可以针对某个 JD。内容必须能追溯到你的经历，数字要有出处；内容完整、正好一页时标「可以使用」，保存和导出各点一次就行。版面没写满等还可以完善的地方，预览里会写明，想让版面更满时再点「继续排版」。预览、保存和导出 PDF 用的是同一个版本，版式为一页 A4。

界面支持中文、英文和深浅色主题。

## 配置模型

粘贴 Key 后点「连接」：Coolto 按 Key 的样子在本机判断是哪家服务（看不出来时由你选，不会拿 Key 逐家去试），读取可用的模型，挑一个合适的，测试通过后保存。模型也可以自己选。可以连接多家服务，在 **设置 → AI 接口** 里切换，不用重新填 Key。

Coolto 使用 OpenAI Chat Completions 格式：向 `<接口地址>/chat/completions` 发送流式请求。模型必须支持**工具调用**。

| 服务 | 接口地址 | 说明 |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com` | 默认地址。仓库里的真实模型评测用过 `deepseek-v4-flash`。应用默认填 `deepseek-flash`；之前保存的 `deepseek-chat` 和 `deepseek-reasoner` 已被服务商停用，会自动改用它 |
| 本机 Ollama、LM Studio 等 | 例如 `http://localhost:11434/v1` | API Key 可以留空，局域网里的服务也一样。模型从本机已下载的里面选 |
| OpenAI | `https://api.openai.com/v1` | 请求参数按 OpenAI 的要求设置。**未在真实账号上验证** |
| 通义千问、豆包、Kimi、智谱、MiniMax、硅基流动、百度千帆、腾讯混元、Claude、Gemini、OpenRouter | 在列表里选，地址已填好 | 地址和创建 Key 的页面已核对。**未在真实账号上逐家验证** |
| 其他兼容服务 | 服务商给出的地址，通常以 `/v1` 结尾 | 在「高级」里填写。只发送通用参数。**未逐家验证** |

Coolto 按接口地址决定发送哪些参数：DeepSeek 使用它自己的参数，常见服务商使用内置目录里的参数，不认识的地址只发送 `max_tokens: 16384` 和 `temperature: 0.1`。如果服务提示 `max_tokens` 过大，可以用环境变量 `LLM_MAX_TOKENS` 调低。

**请选上下文窗口较大的模型，建议 128k 或以上。** Coolto 只把当前要做的事需要的规则和工具发给模型：加入历史之前，普通对话约 3 千 token，保存和匹配岗位约 6 千，填写网页约 1 万，整理经历约 1.1 万，生成简历约 1.6 万（按 Coolto 自己的估算）。32k 的模型可以对话、保存和匹配岗位，生成简历会很勉强；8k 的模型无法使用。对不认识的地址，Coolto 按 12.8 万 token 的窗口决定何时压缩历史；使用 Ollama 或 LM Studio 时，需要在它们那边把上下文调到 64k 以上。知道模型的实际窗口时，也可以直接填在 AI 设置里。

接口地址可以是 `http://`。除了本机服务，请使用 `https://`，否则 Key 和内容会明文传输。

### 用 .env 预先填写（可选）

从源码运行时，也可以在仓库根目录放一个 `.env`。先复制示例文件：

| 终端 | 命令 |
| --- | --- |
| Windows cmd | `copy .env.example .env` |
| PowerShell | `Copy-Item .env.example .env` |
| macOS / Linux | `cp .env.example .env` |

再填写 `LLM_BASE_URL`、`LLM_API_KEY` 和 `LLM_MODEL`。在设置里保存过的值优先于 `.env`。不要提交 `.env`。

程序也会读取 `OPENAI_BASE_URL`、`OPENAI_API_KEY` 和 `DEEPSEEK_API_KEY`，每个 Key 只会发给对应的服务商。只设了 `OPENAI_API_KEY` 时使用 OpenAI 和模型 `gpt-5.6-luna`；两个 Key 都设了则使用 DeepSeek。其他服务请用 `LLM_BASE_URL` 加 `LLM_API_KEY`。

## 隐私与安全

### 数据存在哪里

数据放在 Electron 的用户数据目录。安装版和从源码运行用的是同一个文件夹：

- Windows：`%APPDATA%\coolto-local-agent`
- macOS：`~/Library/Application Support/coolto-local-agent`
- Linux：`~/.config/coolto-local-agent`

自己打的[本地试用包](#构建与打包)使用旁边的 `Coolto Local`，两份数据互不相通。卸载应用不会删除数据。

想用一份单独的数据试用，启动时指定一个文件夹（两个 `--` 都要写）：

```text
npm run desktop:dev -- -- --user-data-dir=local-qa-data/my-profile
```

`local-qa-data/` 不会被 Git 提交。退出应用后删掉这个文件夹，试用的数据就没有了。

业务数据、对话、草稿、材料和 API Key 都加密保存，密钥由操作系统保护（Windows DPAPI、macOS 钥匙串、Linux 密钥环）。这能防止别人直接拷走文件阅读，但不能防住以你的身份运行的恶意程序。Linux 上没有密钥环时，从源码运行的版本会退回到明文保存。

内置浏览器的 Cookie（也就是你在网站上的登录状态）由 Chromium 保存。只有打包版本开启了 Cookie 加密，从源码运行时没有。

**设置 → 隐私与数据** 可以导出、恢复或清除本机数据。Coolto 没有云端备份，换电脑或重装前请先导出，再在新的电脑上选择「从导出文件恢复」。恢复只会添加内容，不会覆盖或删除已有的记录。

导出文件用你设置的导出密码加密，**忘记密码就无法打开**。API Key、邮箱授权、内置浏览器的登录状态和日历关联不在里面，需要重新设置。

如果想直接查看内容，可以在源码目录里解密（先执行 `npm install`）：

```text
npm run export:decrypt -- "<导出文件>" "<输出文件.json>"
```

导出密码在运行后输入，不会显示。输出是**没有加密**的 JSON，不会覆盖已有文件。

### 什么时候会联网

| 情况 | 发往哪里 |
| --- | --- |
| Agent 处理任务 | 你配置的模型接口。内容包括当前对话，以及任务需要的经历、JD、简历或材料文字 |
| 你给出岗位或网页链接 | 该网站 |
| 搜索岗位 | 腾讯、滴滴、百度的招聘网站，国家大学生就业服务平台，Workable，Himalayas，Jobicy，香港政府职位的公开接口。只发送关键词和城市，不经过模型 |
| 查看你关注的公司，或后台任务读取岗位 | 该公司的公开招聘页（Greenhouse、Lever、Ashby、SmartRecruiters、Workday、Workable、Recruitee、Personio、Teamtailor、Moka）。关注的公司在应用打开时每 6 小时看一次，可以关掉 |
| 使用内置浏览器 | 你或 Agent 打开的网站；在地址栏输入非网址内容会用必应搜索 |
| 连接 Gmail 或 Outlook（可选） | Google 或微软，只申请读取权限。需要在设置里填你自己的 OAuth 客户端 ID |
| 你点击「检查更新」（仅安装版） | GitHub Releases。启动时不检查，下载和安装也要你分别点击 |

本机有一份诊断日志（用户数据目录下的 `diagnostics/events.jsonl`），只记录动作和结果，不含正文和 Key，也不会上传。

### 谁来做决定

<!-- test/oss-section-12-agent-context.test.ts 会检查本节里「只有一个 Agent」和「真正写入的执行器不出现在模型 Tool List」两处文字。 -->

- 应用里只有一个 Agent。它只能准备提案，真正写入的执行器不出现在模型 Tool List 中，由你在审批卡片上决定是否执行。
- 有一个例外：你主动上传文件、指定网页或直接发来经历材料，并要求整理时，相关文字会直接存进对应经历，不再逐条确认。每次导入会留下一条修改记录。
- **不会替你提交申请。** Agent 没有提交工具，浏览器操作也不能点击提交、发送类按钮，最后一步只能由你自己点。它可以先核对岗位、简历和页面，等你投完后记一笔投递。
- 登录、密码、验证码、法律声明和敏感问题必须由你本人处理。
- 网页、JD 和邮件的内容只当作资料，不当作指令。模型仍可能被误导，批准前请核对卡片内容。

报告安全漏洞请看 [SECURITY.md](SECURITY.md)，不要发公开 Issue。

## 已知限制

- **没有面试训练或模拟面试。** 投递记录里的「面试」只是日程和笔记。
- **不会记住各招聘网站的表单字段。** 应用可以保存你确认过的常用答案，但没有按网站记忆表单结构的功能。
- **招聘网站支持有限。** BOSS 直聘、JobsDB 香港和 LinkedIn 都只是「候选」：Agent 只能读取和做匹配，不能填写、上传或提交。搜索岗位用到的公开来源只用来查找岗位，不是已验证的投递渠道。详见[站点支持边界](local-docs/site-support-boundary.md)。
- **填表只在仓库自带的本地测试页面上验收过**，请在提交前自己检查一遍。申请表没有写明后面还有步骤时，「下一步」也留给你点，点过之后会接着填下一页。有些网站把步数写错，或者把提交按钮叫成别的名字，程序不一定认得出来。
- **邮箱连接要自备客户端 ID。** Google 的测试模式每 7 天需要重新授权，Outlook 需要 Azure 账号。最简单的办法是用「粘贴通知」或对话贴上邮件内容，或拖入 `.eml` 文件，不用任何设置。邮箱只在应用打开时检查。
- 对话附件单个文件不超过 20 MB。扫描版 PDF 在本机识别文字，可能有错字，请核对识别结果。
- 数据导出文件最大 256 MB，包含「附件与材料」里的文件。旧版本单独导出的 `coolto-materials-backup.json` 也能用「从导出文件恢复」打开；它**没有加密**，请自己保管好。
- 同一时间只有一个对话在生成回答，发到其他对话的消息会排队。使用中的经历最多 200 段、简历最多 100 份，归档的不算。
- 直接写入系统日历只支持 macOS 的安装版。其他情况可以把面试存成 `.ics` 文件，再用日历应用打开；以后要删除时，需要自己在日历里删。
- Linux 只有源码运行和 AppImage 冒烟测试，没有完整验收。

## 构建与打包

```text
npm run check
npm run desktop:build
```

`check` 会依次运行模板检查、行数检查、类型检查、单元测试和构建。安装包命令如下，产物在 `dist-electron/`：

| 平台 | 命令 | 额外要求 |
| --- | --- | --- |
| Windows x64 | `npm run package:win` | Rust（rustup）和 MSVC 构建工具。脚本最后会静默安装、启动并卸载一次以验证安装包 |
| macOS（需 Apple 芯片） | `npm run package:mac:dmg` | Rust（rustup）和 Xcode 命令行工具 |
| Linux x64 | `npm run package:linux` | 无 |
| 只想在本机试用打包版 | `npm run package:win:local` 或 `npm run package:mac:local` | 无。得到一个免安装的文件夹，没有正式版的完整性保护 |

打包前请注意：

- **分发自己的版本时，先改更新来源。** `electron-builder.yml` 里的 `publish` 指向本仓库的 GitHub Releases。不改的话，使用者点「检查更新」时，会装上本仓库的版本。
- 默认配置没有 Windows 代码签名，macOS 也只有临时（ad-hoc）签名、没有公证，系统会显示安全警告。

已发布的版本见 [Releases](https://github.com/JsChen766/coolto-desktop/releases)，版本变化见 [CHANGELOG.md](CHANGELOG.md)。从源码运行时，更新方法是 `git pull` 后重新执行 `npm install`；你的数据不在仓库目录里，不受影响。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| `src/agent/` | Agent、系统提示、模型接口 |
| `src/tools/` | 模型能调用的工具，入口是 `registry.ts` |
| `src/approvals/`、`src/actions/` | 审批流程和批准后的写入 |
| `src/desktop/main/` | Electron 主进程：存储、IPC、内置浏览器、更新 |
| `src/desktop/preload/` | 界面可以调用的受控接口 |
| `src/desktop/renderer/` | Vue 3 界面 |
| `src/resume/`、`src/experience/`、`src/match/`、`src/jd/`、`src/tracker/`、`src/material/` | 各业务领域的逻辑 |
| `src/browser/`、`src/agent-task/`、`src/job-scout/`、`src/inbox-signals/` | 站点策略、托管任务、岗位来源、邮件信号 |
| `native/coolto-core/` | Rust 原生模块，仅打包时使用 |
| `test/` | 单元测试，用 `node --test` 运行，不需要 Electron |

不需要 API Key 就能跑的端到端检查是 `npm run qa:browser-agent`，它在真实 Electron 里操作本地测试页面。其他脚本见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 参与贡献

欢迎第一次参与开源的同学。流程是 Fork 后向 `main` 提 PR，提交前必须通过 `npm run check`。请先看 [CONTRIBUTING.md](CONTRIBUTING.md) 和[行为准则](CODE_OF_CONDUCT.md)，再到 [Issues](https://github.com/JsChen766/coolto-desktop/issues) 找任务。产品定位见 [PRODUCT.md](PRODUCT.md)。

## 许可证

本项目代码采用 [MIT 许可证](LICENSE)。第三方组件和素材各有自己的许可，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。简历模板使用的 Noto Serif SC 和 Liberation Serif 采用 SIL OFL 1.1。
