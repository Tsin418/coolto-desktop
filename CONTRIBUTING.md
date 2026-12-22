# 参与贡献

中文和英文的 Issue、PR 都欢迎。English summary [below](#english-summary).

## 从哪里开始

适合第一次参与的改动：文档和文案、能稳定复现的小 bug、补测试。可以在 [Issues](https://github.com/JsChen766/coolto-desktop/issues) 里找带 `good first issue` 标签的任务，留言说明你想做，再动手。

下面这些改动影响面大，请先开 Issue 商量：Agent 循环和系统提示、审批流程、Key 和凭据处理、打包与更新、招聘网站支持范围、较大的界面改动。

安全漏洞不要发 Issue 或 PR，请按 [SECURITY.md](SECURITY.md) 私密报告。

## 流程

1. Fork 本仓库，从最新的 `main` 建一个分支。不需要申请仓库写权限。
2. 修改代码，一个 PR 只做一件事，不夹带无关的重构或格式化。
3. 运行 `npm run check`，**必须全部通过**才能提 PR。
4. 向本仓库的 `main` 提 PR，按模板写清改了什么、为什么、怎么验证。
5. 评审通过后由维护者以 squash 方式合并。

提交信息建议以 `fix:`、`feat:`、`docs:`、`test:` 开头。

## 本地开发

需要 Node.js 22.13 或更高版本。命令在 Windows、macOS 和 Linux 上相同：

```text
npm install
npm run desktop:dev
```

`npm run dev` 是同一个命令。改界面代码会立即生效；改主进程或预加载脚本后，要退出应用再运行一次。`npm start` 先构建再启动，没有热更新，更接近打包后的样子。

模型接口在应用的 **设置 → AI 接口** 里填写，也可以用 `.env`，见 [README](README.md#配置模型)。很多改动不需要 API Key 就能完成。

开发时建议用一份单独的数据，免得动到你自己的求职资料。两个 `--` 都要写，`npm start` 的写法相同：

```text
npm run desktop:dev -- -- --user-data-dir=local-qa-data/my-profile
```

| 命令 | 用途 |
| --- | --- |
| `npm run check` | 提 PR 前必跑：模板检查、行数检查、类型检查、单元测试、构建。大约 5 到 10 分钟 |
| `npm run test` | 只跑单元测试 |
| `node --import tsx --test test/某个文件.test.ts` | 只跑一个测试文件 |
| `npm run typecheck` | 检查共享代码和测试的类型 |
| `npm run desktop:typecheck` | 检查桌面主进程、预加载脚本和界面的类型 |
| `npm run check:source-lines` | 只检查文件行数 |
| `npm run qa:browser-agent` | 在真实 Electron 里操作本地测试页面，不需要 Key |

提 PR 后，GitHub 会在 Windows 和 macOS 上再跑一遍 `npm run check`。单元测试不会启动 Electron，所以改了界面或可见行为时，请自己在应用里点一遍，并在 PR 里写明系统和步骤。

其他脚本按需要使用，都不是提 PR 的必要条件：

| 命令 | 用途 |
| --- | --- |
| `npm run qa:resume-renderer` | 在真实 Electron 里排版示例简历并导出 PDF |
| `npm run qa:agent-tasks-ui`、`npm run qa:phase-2:ui` | 检查 Agent 任务页、个人信息和偏好页。改了这些界面时运行 |
| `npm run qa:agent-harness` | 检查托管任务和加密邮件在磁盘上的读写 |
| `npm run qa:phase-2`、`npm run qa:phase-4-c2`、`npm run qa:phase-4-c3` | 把上面几项和相关单元测试一起跑 |
| `npm run qa:browser-shell` | 检查内置浏览器的窗口。它会占用键盘焦点并模拟复制粘贴，**可能影响剪贴板**，运行时不要操作电脑 |
| `npm run desktop:driver -- launch` | 用单独的数据启动应用，再用 `click`、`type`、`screenshot`、`quit` 等子命令操作它 |
| `npm run pdf:export -- --structure 简历.json --out 简历.pdf` | 把简历数据导出成 PDF。先运行 `node --import tsx scripts/gen-local-structure.ts` 可以得到示例数据 `local-output/structure.json` |
| `npm run eval:resume-agent`、`npm run eval:inbox-association -- --input 用例.jsonl` | 用真实模型评测。**需要在 `.env` 里填你自己的 Key，会产生费用** |
| `npm run eval:tail-repair` | 目前不能用：它的准备步骤落后于现在的简历流程，还没调用模型就会报错 |
| `npm run qa:job-scout` | 会访问 Greenhouse 和 Lever 的公开接口 |
| `npm run qa:browser-webmail-live` | 需要你自己登录真实邮箱，只读 |

`sync:resume-template`、`native:build:*`、`desktop:build:protected` 和 `verify:*` 供维护者发布时使用，其中 `sync:resume-template` 需要不公开的仓库。

排查问题时可以看本机诊断日志，见 [`local-docs/local-diagnostics.md`](local-docs/local-diagnostics.md)。

## 代码要求

- `src/` 下每个 `.ts`、`.vue`、`.css` 文件不超过 250 行，超出会导致检查失败。请按职责拆分，不要压缩格式来凑行数。
- 主进程和共享代码是 ESM，内部 import 要带 `.js` 后缀。界面使用 Vue 3 `<script setup lang="ts">`。
- 修 bug 时加一个在旧代码上会失败的测试。不要删除测试或放宽阈值来让检查通过。
- 界面沿用现有的颜色变量、组件和 Lucide 图标，同时支持键盘操作、深浅色和中英文。
- 写入业务数据必须经过「提案 → 用户批准 → 宿主执行」，不能给模型直接写入的工具。
- 界面进程不能读到已保存的 API Key、令牌或文件的绝对路径。
- 网页、JD、邮件和模型输出都是不可信的输入。

更完整的数据和产品约束写在 [`AGENTS.md`](AGENTS.md)。那份文件是给 AI 编程助手的，其中「先向用户确认」「不提交、不推送」等协作步骤不针对你在自己 Fork 里的工作。

## 提交前自查

- **没有密钥和个人数据。** 包括代码、测试、日志、截图和 PR 描述。示例用 `sk-***`、`name@example.com` 这类占位符。如果误提交了真实 Key，请立刻到服务商处作废，只删除提交是不够的。
- **只暂存自己改的文件。** 用 `git add <路径>`，提交前看一遍 `git diff --staged`。
- **依赖和脚本要说明理由。** 改动 `package.json`、lockfile、`scripts/`、CI 或打包流程时，在 PR 里写清为什么需要、来源是否可信。
- **素材要有许可证。** 新增字体、图片、数据文件时，写明来源，并更新 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- **不夸大站点支持。** 涉及招聘网站的说法要与 [`local-docs/site-support-boundary.md`](local-docs/site-support-boundary.md) 一致。
- **文档同步。** 行为变了，就同时更新 `README.md` 和 `README.en.md`；用户能感受到的变化写进 [CHANGELOG.md](CHANGELOG.md) 的「未发布」一节。

参与讨论请遵守[行为准则](CODE_OF_CONDUCT.md)。你提交的内容按本仓库的 [MIT 许可证](LICENSE) 授权。

## English summary

- Fork the repository, branch from the latest `main`, and open a pull request against `main`. You do not need write access.
- You need Node.js 22.13 or newer. Run `npm install`, then `npm run desktop:dev`.
- To keep test data apart from your own, start with `npm run desktop:dev -- -- --user-data-dir=local-qa-data/my-profile` (both `--` are needed).
- `npm run check` must pass before you open a pull request. If you change anything visible, also try it in the real app and say which OS you used.
- Every `.ts`, `.vue` and `.css` file under `src/` is limited to 250 lines. Bug fixes need a test that fails on the old code.
- Discuss changes to the Agent loop, approvals, credentials, packaging or job site support in an issue first.
- Business data may be written only after the user approves a proposal. Never give the model a tool that writes directly.
- Do not commit real keys, personal data or assets without a clear licence.
- Report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).
