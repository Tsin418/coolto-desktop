# Coolto

**中文** | [English](README.en.md)

Coolto 是一个求职用的桌面应用。它帮你整理经历、对照岗位描述（JD）分析匹配度、生成一页简历，并记录每次投递的进展。

- **适合谁**：正在找工作，并且愿意自己准备一个大模型接口（API）的人。不需要注册 Coolto 账号，应用本身不收费；模型费用由你和模型服务商结算。
- **留在你电脑上的**：经历、JD、简历、投递记录、材料和对话。本仓库的版本没有 Coolto 云端，不做云同步。
- **会离开你电脑的**：你让 Agent 干活时，完成任务所需的内容会发给你自己配置的模型接口。其他联网情况见[隐私与安全](#隐私与安全)。

技术上它是 Electron + Vue 3 桌面程序，加一个用 TypeScript 写的本地 Agent。代码采用 MIT 许可证。

## 快速开始

需要 [Git](https://git-scm.com/) 和 [Node.js](https://nodejs.org/) 22.13 或更高版本。下面的命令在 Windows（cmd 或 PowerShell）、macOS 和 Linux 上相同：

```text
git clone https://github.com/JsChen766/coolto-desktop.git
cd coolto-desktop
npm install
npm run desktop:dev
```

窗口打开后：

1. 进入 **设置 → AI 接口**，填写接口地址、模型名和 API Key，点保存。怎么填见[配置模型](#配置模型)。
2. 回到对话，直接说你要做什么，例如「把这份简历里的经历整理入库」（可附上 PDF、DOCX、TXT 或 MD 文件），或粘贴一段 JD 让它分析匹配度。
3. Agent 准备好要保存的内容后会弹出审批卡片，你接受后才写入。

启动不了时先检查：

| 现象 | 处理 |
| --- | --- |
| 安装或启动报语法、模块错误 | 用 `node -v` 确认版本不低于 22.13 |
| `npm install` 卡在下载 Electron | 网络问题。可以把环境变量 `ELECTRON_MIRROR` 设为你信任的镜像地址后重试 |
| 第二次启动没有新窗口 | 应用只允许一个实例，会切回已打开的窗口；关闭窗口后它可能仍在系统托盘里 |

## 主要功能

侧栏有六个入口：

- **新对话**：用自然语言交代任务。支持附件、流式回复、工具执行过程和审批卡片。
- **经历仓库**：把经历存成可反复使用的素材，支持搜索、筛选、归档和恢复。同一段经历可以用在多份简历里。
- **求职仓库**：保存 JD（粘贴原文或给出公开链接）、简历和你自己的原始投递文件。可以基于 JD 和经历生成匹配分析，列出匹配点、缺口和依据。
- **材料库**：在本机保存 PDF、DOCX、TXT、MD、PNG、JPG 文件。图片用本机的中英文 OCR 识别文字。
- **投递追踪**：用看板、时间轴或日历查看投递，记录面试、笔记和提醒。
- **Agent 任务**：在内置浏览器里执行你授权的任务，例如读取 Greenhouse 或 Lever 上某家公司公开的岗位并筛选。可以随时暂停、接管或停止，只在应用打开时运行。

**简历**可以是通用版，也可以针对某个 JD。内容必须能追溯到你的经历，数字要有出处；达不到质量要求时会写明原因。预览、保存和导出 PDF 用的是同一个版本，版式为一页 A4。

界面支持中文、英文和深浅色主题。

## 配置模型

Coolto 使用 OpenAI Chat Completions 格式：向 `<接口地址>/chat/completions` 发送流式请求。模型必须支持**工具调用**。

| 服务 | 接口地址 | 说明 |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com` | 默认地址。仓库里的真实模型评测用过 `deepseek-v4-flash`。应用默认填的模型名是 `deepseek-chat`；如果服务商提示模型不存在，请换成它当前提供的名字 |
| 本机 Ollama、LM Studio 等 | 例如 `http://localhost:11434/v1` | API Key 可以留空。如果之前保存过其他服务的 Key，设置会要求填写，随便填几个字符即可。模型名填本机已下载的模型 |
| OpenAI | `https://api.openai.com/v1` | 请求参数按 OpenAI 的要求设置。**未在真实账号上验证** |
| 其他兼容服务 | 服务商给出的地址，通常以 `/v1` 结尾 | 只发送通用参数。**未逐家验证** |

Coolto 按接口地址决定发送哪些参数：DeepSeek 使用它自己的参数，常见服务商使用内置目录里的参数，不认识的地址只发送 `max_tokens: 16384` 和 `temperature: 0.1`。如果服务提示 `max_tokens` 过大，可以用环境变量 `LLM_MAX_TOKENS` 调低。

**请选上下文窗口较大的模型，建议 128k 或以上。** 一次普通对话在加入历史之前就要用掉约 2.8 万 token，32k 的模型很勉强，8k 的模型无法使用。对不认识的地址，Coolto 按 12.8 万 token 的窗口决定何时压缩历史；使用 Ollama 时需要自行调大它的上下文窗口。

接口地址可以是 `http://`。除了本机服务，请使用 `https://`，否则 Key 和内容会明文传输。

### 用 .env 预先填写（可选）

从源码运行时，也可以在仓库根目录放一个 `.env`。先复制示例文件：

| 终端 | 命令 |
| --- | --- |
| Windows cmd | `copy .env.example .env` |
| PowerShell | `Copy-Item .env.example .env` |
| macOS / Linux | `cp .env.example .env` |

再填写 `LLM_BASE_URL`、`LLM_API_KEY` 和 `LLM_MODEL`。在设置里保存过的值优先于 `.env`。不要提交 `.env`。

程序也会读取 `OPENAI_BASE_URL`、`OPENAI_API_KEY` 和 `DEEPSEEK_API_KEY`，每个 Key 只会发给对应的服务商。只设了 `OPENAI_API_KEY` 时使用 OpenAI 和模型 `gpt-4.1-mini`；两个 Key 都设了则使用 DeepSeek。其他服务请用 `LLM_BASE_URL` 加 `LLM_API_KEY`。

## 隐私与安全

### 数据存在哪里

数据放在 Electron 的用户数据目录。从源码运行时，它是：

- Windows：`%APPDATA%\coolto-local-agent`
- macOS：`~/Library/Application Support/coolto-local-agent`
- Linux：`~/.config/coolto-local-agent`

业务数据、对话、草稿、材料和 API Key 都加密保存，密钥由操作系统保护（Windows DPAPI、macOS 钥匙串、Linux 密钥环）。这能防止别人直接拷走文件阅读，但不能防住以你的身份运行的恶意程序。Linux 上没有密钥环时，从源码运行的版本会退回到明文保存。

内置浏览器的 Cookie（也就是你在网站上的登录状态）由 Chromium 保存。只有打包版本开启了 Cookie 加密，从源码运行时没有。

**设置 → 隐私与数据** 可以导出或清除本机数据。导出文件用你设置的导出密码加密，可以在源码目录里解密查看（先执行 `npm install`）：

```text
npm run export:decrypt -- "<导出文件>" "<输出文件.json>"
```

导出密码在运行后输入，不会显示。输出是**没有加密**的 JSON，不会覆盖已有文件，也不能导回应用。忘记导出密码就无法打开。

### 什么时候会联网

| 情况 | 发往哪里 |
| --- | --- |
| Agent 处理任务 | 你配置的模型接口。内容包括当前对话，以及任务需要的经历、JD、简历或材料文字 |
| 你给出岗位或网页链接 | 该网站 |
| 读取公开岗位 | Greenhouse 或 Lever 的公开接口 |
| 使用内置浏览器 | 你或 Agent 打开的网站；在地址栏输入非网址内容会用必应搜索 |
| 连接 Gmail 或 Outlook（可选，需自备 OAuth Client ID） | Google 或微软，只申请读取权限 |
| **运行打包后的安装版** | 启动时向 `home.coolto.com.cn` 检查更新，见[构建与打包](#构建与打包)。用 `npm run desktop:dev` 运行时不检查 |

本机有一份诊断日志（用户数据目录下的 `diagnostics/events.jsonl`），只记录动作和结果，不含正文和 Key，也不会上传。

### 谁来做决定

<!-- test/oss-section-12-agent-context.test.ts 会检查本节里「只有一个 Agent」和「真正写入的执行器不出现在模型 Tool List」两处文字。 -->

- 应用里只有一个 Agent。它只能准备提案，真正写入的执行器不出现在模型 Tool List 中，由你在审批卡片上决定是否执行。
- 有一个例外：你主动上传文件、指定网页或直接发来经历材料，并要求整理时，相关文字会直接存进对应经历，不再逐条确认。每次导入会留下一条修改记录。
- **没有你的批准，不会替你提交申请。** 普通的浏览器操作不能点击提交、发送类按钮。受控投递要先由你确认具体的岗位、简历和页面。
- 登录、密码、验证码、法律声明和敏感问题必须由你本人处理。
- 网页、JD 和邮件的内容只当作资料，不当作指令。模型仍可能被误导，批准前请核对卡片内容。

报告安全漏洞请看 [SECURITY.md](SECURITY.md)，不要发公开 Issue。

## 已知限制

- **没有面试训练或模拟面试。** 投递记录里的「面试」只是日程和笔记。
- **不会记住各招聘网站的表单字段。** 应用可以保存你确认过的常用答案，但没有按网站记忆表单结构的功能。
- **招聘网站支持有限。** BOSS 直聘、JobsDB 香港和 LinkedIn 都只是「候选」：Agent 只能读取和做匹配，不能填写、上传或提交。Greenhouse 和 Lever 只用来查找岗位，不是已验证的投递渠道。详见[站点支持边界](local-docs/site-support-boundary.md)。
- **受控填表和提交只在仓库自带的本地测试页面上验收过**，不能当作稳定的自动投递。
- 记录投递时必须选择简历库里的一份简历，目前不能选择你自己添加的「原始简历」。
- 经历的「版本记录」只显示当前版本，修改前的正文不会保留。
- 对话附件单个文件不超过 20 MB；扫描版 PDF 没有文字层，无法读取。
- 数据导出文件不含原始文件，目前也不能导回应用；解密查看需要源码环境。材料库备份**没有加密**，而且只能恢复到创建它的那份本机数据里。
- 写入系统日历只支持 macOS，并且需要打包版本里的原生模块。
- Linux 只有源码运行和 AppImage 冒烟测试，没有完整验收。
- `npm run dev` 和 `npm run logout` 是旧版命令行入口，仍要求登录 Coolto 后端，在本仓库里无法使用。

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

打包前请注意：

- **先改更新地址。** `electron-builder.yml` 里的 `publish.url` 指向 `https://home.coolto.com.cn/downloads/`。不改的话，你打的包会在启动时到那里检查更新；Windows 版发现新版本会自动下载，并在退出时安装，从而覆盖你自己的构建。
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

不需要 API Key 就能跑的端到端检查是 `npm run qa:browser-agent`，它在真实 Electron 里操作本地测试页面。

## 参与贡献

欢迎第一次参与开源的同学。流程是 Fork 后向 `main` 提 PR，提交前必须通过 `npm run check`。请先看 [CONTRIBUTING.md](CONTRIBUTING.md) 和[行为准则](CODE_OF_CONDUCT.md)，再到 [Issues](https://github.com/JsChen766/coolto-desktop/issues) 找任务。产品定位见 [PRODUCT.md](PRODUCT.md)。

## 许可证

本项目代码采用 [MIT 许可证](LICENSE)。第三方组件和素材各有自己的许可，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。简历模板使用的 Noto Serif SC 和 Liberation Serif 采用 SIL OFL 1.1。
