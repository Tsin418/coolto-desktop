# Coolto 桌面端加固打包运行手册

本文件面向后续 Agent 和发布维护者。涉及 Windows/macOS 打包、源码保护、安装器验证、签名或自动更新时，
必须先阅读本文件，再检查当前工作树、`package.json`、`electron-builder.yml` 和正式 Roadmap。历史数值仅用于
追溯；重新构建后应以当轮自动验证和文件哈希为准。

## 1. 当前目标和安全边界

当前方案的目标是提高静态提取和普通逆向的成本，同时保持 Windows x64 与 macOS（Intel / Apple 芯片各一个包）的跨机器兼容性。
它不是不可破解的 DRM，也不能承诺专业逆向者永远拿不到运行时明文。

| 对手/动作 | 当前防护效果 |
| --- | --- |
| 直接解开 `app.asar` 查主进程源码 | 只能看到小型 loader 和 AES-GCM 密文，不能直接读取 Main 源码 |
| 修改密文、替换 Rust 模块或重打 ASAR | AES-GCM、原生模块哈希、ASAR integrity 和 Electron Fuses 会 fail-closed |
| 一般 JavaScript 静态分析 | 主进程依赖合并、压缩后整体加密；核心质量算法在 Rust 中 |
| 专业动态调试、进程注入、内存抓取 | 仍可能在运行时截获或分析，不得宣称绝对不可破解 |
| Renderer/Preload 静态分析 | 仅压缩且无 source map，不是同等级加密；敏感算法和长期密钥不得放在这里 |

ASAR 本身只是归档，不是加密。真正的主进程保护来自每次正式构建生成的随机 256-bit 密钥、
AES-256-GCM 密文和 Rust 内部认证解密执行。

## 2. 发布架构

正式构建链如下：

```text
TypeScript Main
  → electron-vite 单文件 CJS（ESM-only 依赖和动态块必须内联）
  → AES-256-GCM 加密为 out/main/index.bin
  → out/main/index.cjs 替换为小型完整性校验 loader
  → 随机密钥编入当轮 Rust/NAPI release 模块
  → electron-builder 打入 ASAR + extraResources/native/coolto-core.node
  → Fuses/ASAR/密文/原生导出审计
  → 平台安装或 Bundle 验收
```

Rust 的 `runProtectedMain` 在原生模块内认证、解密并执行 Main。正式模块不得导出返回明文 Buffer/String 的
解密 API，尤其不得重新增加 `decryptProtectedMain`。

## 3. 关键文件

| 文件 | 职责 |
| --- | --- |
| `electron.vite.config.ts` | Main 单文件 CJS、ESM-only 依赖内联、压缩和 native SHA 注入 |
| `scripts/build-native-core.mjs` | 生成当轮随机密钥，构建 Windows x64 或 macOS 双架构 Rust 模块 |
| `native/coolto-core/build.rs` | 将构建密钥校验后编入 Rust；直接开发构建才允许固定 fallback key |
| `native/coolto-core/src/lib.rs` | AES-GCM 认证解密、V8 执行和原生质量算法 |
| `scripts/protect-main-bundle.mjs` | 加密完整 Main、生成 loader、阻止已知 ESM-only 包残留为 `require()` |
| `scripts/verify-release-hardening.mjs` | 检查 ASAR、密文、额外 Main 块、原生接口、source map 和 Electron Fuses |
| `scripts/verify-windows-installer.mjs` | 隔离安装、哈希对比、真实 bootstrap/Renderer 验收、卸载清理 |
| `scripts/verify-packaged-features.mjs` | 启动打包后的应用，像用户一样走一遍主要功能（见 4.4） |
| `scripts/install-mac-native-packages.mjs` | 给 Mac 双架构打包补齐另一架构的 `@napi-rs` 原生包 |
| `scripts/package-local.mjs` | 不需要 Rust 的本地试用包，不是发行包（见 4.5） |
| `scripts/check-release.mjs` | 打包前确认版本号高于已发布版本、tag 一致、`CHANGELOG.md` 有这一版（见 10.3） |
| `scripts/upload-draft-release.mjs` | 核对更新元数据与文件后，上传到 GitHub Release 草稿，写入说明和 SHA-256 |
| `scripts/package-next-version.mjs` | 把同一次构建再打包成高一号的版本，只供升级检查使用（见 4.6） |
| `scripts/verify-upgrade.mjs` | 真实安装、覆盖升级、应用内更新、卸载，并核对数据仍在（见 4.6） |
| `build/installer.nsh` | 卸载时删除更新缓存和 `coolto://` 注册，保留用户数据 |
| `electron-builder.yml` | ASAR、Fuses、平台目标、原生 extraResources、签名和更新源 |
| `.github/workflows/package-check.yml` | PR 门禁：两个系统真实打包、验证、使用打包后的应用，并上传安装包和截图 |
| `.github/workflows/win-release.yml` / `mac-release.yml` | 手动运行：打包、验证，上传到 GitHub Release 草稿 |

`native/coolto-core/artifacts/` 已被 `.gitignore` 忽略，其中 `.main-key` 是临时构建秘密。不得打印、提交、
上传或复制到发行包；只允许构建脚本读取。

## 4. 不得打乱的发布顺序

### 4.1 通用准备

1. 阅读 `AGENTS.md`、本文件和正式 Roadmap 的当前记录。
2. 检查 `git status`，保留用户已有改动，确认本次版本号。
3. 运行 `npm run check`。
4. 检查生产依赖风险；需要联网时使用 npm 官方 registry。
5. 再运行平台正式打包命令。

重要：`npm run check` 的最后一步是普通 `desktop:build`，会把 `out/main/index.cjs` 重新生成成明文构建结果。
因此发布产物必须由后续 `package:win` 或 `package:mac:*` 重新执行受保护构建。不能在正式打包后又运行
`desktop:build`，然后把 `out/` 当作已加密产物检查或分发。

### 4.2 Windows Intel/AMD x64

正式命令：

```powershell
npm run check
npm run package:win
```

`package:win` 必须完整执行以下链路：

```text
native:build:win
→ desktop:build:protected
→ electron-builder --win nsis --x64
→ verify:release:win
→ verify:installer:win
```

不要为了节省时间把一次旧 Rust 构建的 `.main-key`/`.node` 当成新版本正式产物。每次正式发布应运行完整
`package:win`，让密钥和原生模块成对刷新。随机密钥会使同版本重复构建的 SHA-256 不同；一旦产物已经对外
发布，需要重建时应提升版本号，避免同版本多哈希。

安装器验收不是“进程存活 10 秒”。它必须：

1. 静默安装到工作区内的隔离目录。
2. 对比安装后 EXE/ASAR 与 `win-unpacked` 哈希。
3. 等待安装文件稳定，再启动独立 user-data 实例。
4. 收到 `COOLTO_MAIN_BOOTSTRAP_READY`，证明 Rust 解密后的 Main 已同步执行完成。
5. 继续保持 Renderer 正常运行，且没有早退。
6. 精确终止测试进程树、静默卸载并确认隔离目录清理。

不得通过 `--disable-gpu` 让正式冒烟测试绕过 Renderer/GPU 路径。最终仍需在一台正常 Intel/AMD x64
Windows 机器上卸载失败旧版、正常点击安装并人工启动一次。

### 4.3 macOS（Intel 与 Apple 芯片）

Windows 不能可信地产出或验收 `lipo`、DMG 和 codesign 结果。必须在 Apple 芯片的 macOS 构建机或
GitHub Actions 上执行：

```bash
npm run check
npm run package:mac:dmg
```

产物是两个独立的应用：`dist-electron/mac/Coolto.app`（x64）和 `dist-electron/mac-arm64/Coolto.app`，各有
zip 和 dmg。不做 Universal 应用：`@napi-rs/canvas` 每个架构一个原生文件，electron-builder 无法合并。npm 只安装
本机架构的原生包，所以 `package:mac*` 会先运行 `scripts/install-mac-native-packages.mjs` 补齐另一架构。
每个应用只带自己架构的那份，排除规则写在顶层 `files`。不要写成 `mac.files`：平台一级的 `files` 只有排除项时，
electron-builder 会先补一条“全部文件”，把整个仓库的源码装进应用（2026-12-25 的 macOS 打包检查因此失败，
`test/packaged-canvas-per-arch.test.ts` 按打包工具自己的读法逐个平台检查）。

`native:build:mac` 必须在同一轮随机密钥下分别构建 arm64/x64，再用 `lipo` 合并原生模块。验证至少包括：

- 两个应用的 `Contents/MacOS/Coolto` 分别是 `x86_64` 和 `arm64`；
- 两个应用的 `Contents/Resources/native/coolto-core.node` 都同时含两种架构；
- `verify:release:mac` 对两个应用都通过；
- `codesign --verify --deep --strict` 通过；
- zip、dmg 和 `latest-mac.yml` 来自同一轮构建。

当前 macOS 使用 ad-hoc 签名，未 notarize。

### 4.4 打包后的功能检查

```bash
npm run verify:packaged -- dist-electron/win-unpacked
npm run verify:packaged -- dist-electron/mac-arm64/Coolto.app
```

脚本用临时数据目录启动真实的打包应用，只通过页面操作（Fuses 关闭了 Node 调试口），依次做 37 项检查：跳过引导、
保存 AI 接口、聊天、导入 PDF 和 DOCX、图片 OCR、手填和粘贴岗位、匹配报告、生成一页简历并确认内置字体已加载、
导出 PDF、未达标简历确认后使用、记录投递、粘贴通知、到点提醒、`.ics` 文件、内置浏览器填表（不提交）、
检查更新的提示、中英文和深浅色页面、刷新和重启后的待确认卡片、退出且不留进程、确认数据目录里没有可读的个人信息、
重启后数据仍在、导出、清除、恢复后数量一致。最后确认应用除了那次“检查更新”的 `github.com` 以外，没有访问本机以外的
地址（网络在检查期间被切断）。模型是脚本里的本机模拟服务，不需要密钥。
失败时退出码非 0，并输出页面文字、应用日志和截图目录。

保存和选择文件的系统对话框无法由脚本操作，所以同时给出 `COOLTO_CHECK_DIALOG_FOLDER`、`--user-data-dir` 和
`--remote-debugging-port` 时，应用改为在该文件夹里存取文件（`src/desktop/main/check-file-dialogs.ts`）。
系统对话框本身、签名和用 Cmd+Q 或关闭按钮退出仍需人工检查。

`quit` 这一步要求 10 秒内退完，不要放宽。它在处理器占满的 Windows 上超时过（2026-12-25）：`quit` 事件之后
Chromium 还要逐个结束子进程，并为网络进程最多等 10 秒，而每个进程最后收尾的常是最低优先级的后台线程，
处理器一直占满时 Windows 几秒才给它一次机会；空白 Electron 应用在同样条件下也一样慢。`src/desktop/main/quit-finish.ts`
在 `quit` 之后提高各进程的优先级，并在 Cookie 都已写完时直接结束网络进程，主进程仍正常收尾。网络日志因此会缺最后
几条，所以检查在退出前先等自己的一个标记请求写进日志，之前的请求就一定都在里面。处理器占满又刚启动几秒就退出时，
主进程自己的后台线程仍可能让退出拖到十几秒（实测 12 次中 4 次超过 10 秒），这部分应用管不到。再次超时时，先看当时的处理器占用，以及还剩
哪个进程、线程的优先级，再怀疑应用。

### 4.5 本地试用包（不需要 Rust）

`npm run package:win:local` / `npm run package:mac:local` 用普通 `desktop:build` 生成未压缩成安装器的应用，
放在 `dist-electron/local`。它没有加密主进程、没有原生模块，启动日志会写明 `unprotected package`，不能检查更新，
数据放在独立的 “Coolto Local” 目录，也不会接管 `coolto://` 链接。它不是发行包，`verify-release-hardening.mjs`
会拒绝它。检查功能时加 `--unprotected`。

### 4.6 安装、升级和卸载检查

`Package check` 在 4.4 之后运行，两个系统各一次：

```bash
node scripts/package-next-version.mjs   # 同一次构建，版本号加一，不重新编译、不压缩
node scripts/verify-upgrade.mjs
```

它使用安装版的真实位置和数据目录，依次：安装到自选文件夹（含空格和中文）、像用户一样写入数据、关闭应用后覆盖安装、
运行中覆盖安装（仅 Windows）、从账户菜单更新、卸载、重新安装。每一步都核对版本号、全部数据、保存的密钥仍可用，
以及“已安装的应用”、桌面和开始菜单各只有一项。电脑上已有 Coolto 或它的数据时，脚本拒绝运行；
`verify:installer:win`（`package:win` 的最后一步）同样如此。只在构建机上运行，不要为它卸载自己的 Coolto。

macOS 上脚本把密钥预先授权给两个版本，代替用户点“始终允许”；真实用户更新后会看到一次钥匙串密码提示。最后一步只记录
Gatekeeper 对带隔离标记的应用的判断，不作为通过条件。安装向导的页面和 Gatekeeper 的对话框仍需人工检查。

卸载保留用户数据（Windows：`%APPDATA%\coolto-local-agent`；macOS：
`~/Library/Application Support/coolto-local-agent`），重新安装后仍在。想删除数据的用户应先在应用里清除本机数据。

## 5. 自动门禁必须保留

发布审计至少应持续拒绝以下情况：

- ASAR 内存在产品 `.ts`、`.tsx`、`.vue`、source map 或 `.cjsc`；
- `out/main` 除 `index.cjs` loader、`index.bin` 密文和 `material-ocr-worker.cjs` 外还有其他代码块。OCR 在独立的
  utility process 里运行，必须有自己的入口文件；它不含 Agent 逻辑，上限 64 KB，并随整个 ASAR 检查受保护提示词；
- 密文缺少 `CLTOENC1` header、尺寸异常或可直接检出受保护提示词；
- loader 超出合理上限，暗示主逻辑重新进入明文 loader；
- Rust 模块缺失、过小、缺少 `runProtectedMain` 或暴露明文解密接口；
- 主进程包或 OCR 子进程运行时 require 的包（含子依赖、数据文件）不在包里，或某个生产依赖的许可证文件丢失
  （`scripts/support/packaged-runtime-modules.mjs`，`verify-release-hardening` 和打包功能检查的 bundled files 都会跑）。
  `electron-builder.yml` 的 `files` 排除只在界面用或已打进主进程包的依赖；新增排除前先跑这项检查；
- ASAR integrity、OnlyLoadAppFromAsar、Cookie encryption 等预期 Fuse 状态漂移；
- Windows 安装副本没有完成真实 bootstrap，或只停在 Electron 错误对话框。

增加新的 ESM-only 主进程依赖时，不能只验证开发模式和普通 build。必须确认它被 Main bundle 内联，或提供
真正兼容 CJS 的导出，再运行完整安装包验收。

## 6. 已知失败与禁止回退

### 0.1.0：`cachedDataRejected`

V8 `.cjsc` cached data 与构建环境耦合，在另一台 Intel/AMD x64 Windows 上被拒绝。禁止恢复 electron-vite
bytecode 作为通用发行壳，也不得把“在构建机可运行”当作跨机器兼容证据。

### 0.1.1：`ERR_PACKAGE_PATH_NOT_EXPORTED`

`pi-ai` 和 `pi-agent-core` 只提供 ESM import，但当时被 externalize 为 CJS `require()`。同时旧冒烟测试只看
进程是否退出，错误对话框仍会让进程保持存在，从而产生假阳性。当前配置必须继续内联这两个依赖和动态块，
测试必须继续依赖 bootstrap 标记。

### NSIS 安装后立即启动的 GPU 子进程短暂失败

安装目录和 `win-unpacked` 文件完整一致时，安装器刚退出即启动可能遇到 Windows/安全软件仍占用新释放 DLL。
当前测试保留短暂落盘稳定期，但不禁用 GPU。如果稳定期后仍失败，应检查完整 stderr、运行库和文件哈希，
不得单纯延长等待时间掩盖持续性故障。

## 7. 签名、分发和更新限制

- Windows 当前 `NotSigned`，SmartScreen/“未知发布者”提示仍可能出现；加密壳不能替代 Authenticode。
- macOS 当前仅 ad-hoc 签名，第一次打开会被 Gatekeeper 拦下：先打开一次，再到“系统设置 → 隐私与安全性”点“仍要打开”
  （尝试打开后约一小时内可见）。macOS 15 起，按住 Control 点击不再能绕过。正式外部分发应使用 Developer ID 并 notarize。
- ad-hoc 签名每次构建都不同，所以 macOS 更新后会再次询问钥匙串密码；用户应选“始终允许”。
- 两个 workflow 都不读取签名证书，配置证书 secret 目前没有任何作用。
- 免费自签名证书不能建立公有系统信任，不能承诺不提示。
- 更新源是本仓库的 GitHub Releases（见第 10 节）。Release 里没有安装包时，应用会说明并提供发布页入口。
- 安装包只应从受控网站/GitHub Release 提供，并同时公布版本、平台、架构、文件大小和 SHA-256。

签名和更新地址变更都属于发布配置决策。后续 Agent 必须先向用户确认确切证书方案和 HTTPS 地址，不能猜测。

## 8. 当前已验证基线

截至 2026-08-14，本地 Windows 已验证版本为 `0.1.2`：

- 目标：Windows Intel/AMD x64；
- 安装器：`dist-electron/Coolto-0.1.2-x64.exe`；
- 大小：136,002,609 bytes；
- SHA-256：`5CC790085FE3620165EBFDA789D7FA3D62C4CFCE071B3DCE43FC98475288ABF9`；
- Rust tests：3/3；
- 项目测试：460 passed、0 failed、2 skipped（macOS-only）；
- ASAR：仅 1,097-byte Main loader 和 853,561-byte Main 密文；
- 原生模块：262,144 bytes；
- Fuses：自动审计通过；
- NSIS：隔离安装、真实 bootstrap、Renderer 保持运行、卸载和清理通过；
- Authenticode：`NotSigned`。

这些数字只描述该次构建。任何重新执行完整打包都会生成新密钥和新哈希，必须同步更新本节与正式 Roadmap。

## 9. Agent 交付清单

每次发布任务结束前，Agent 应明确报告：

1. 实际运行了哪些完整命令，哪些平台只能留待对应系统验证。
2. `npm run check`、Rust tests、release audit、安装/Bundle 验收的真实结果。
3. 产物绝对路径、版本、架构、大小和 SHA-256。
4. Authenticode/codesign/notarization 的真实状态。
5. GitHub Release 草稿里有哪些文件，是否已由维护者发布。
6. 哪些代码被加密、哪些仅压缩，以及动态逆向仍存在的边界。
7. 是否 commit、是否 push；没有用户明确授权时不得执行。
8. 把真实结果、失败与遗留项写回正式 Roadmap，不能因局部测试通过提前标记完成。

## 10. 自动更新与发布源（2026-08-15 起）

### 10.1 发布源

更新来自 `JsChen766/coolto-desktop` 的 GitHub Releases（`electron-builder.yml` 的 `publish`，打包时写入
`app-update.yml`）。发布页链接在 `src/desktop/renderer/src/updates/release-page.ts`，fork 时两处一起改。

每个 Release 必须包含安装包、`latest.yml` / `latest-mac.yml` 和 blockmap。没有 `latest*.yml` 的 Release 会被当作
“没有适合本机系统的安装包”。草稿和 pre-release 不会被应用找到。

`COOLTO_UPDATE_FEED_URL` 可改用别的更新源；打包后的应用只接受本机地址（`127.0.0.1` / `localhost`）。

0.1.26 及更早的已安装版本仍读取旧地址 `https://home.coolto.com.cn/downloads/`。本仓库的 workflow 不再更新该服务器，
这些用户需要手动安装一次新版本，或由服务器维护者在旧地址放一次新版本。

### 10.2 客户端更新链路

应用启动时不联网检查，也不会自己下载或在退出时安装。账户菜单里依次点击三次：

1. “检查更新”：访问 GitHub，得到“已是最新版本”、新版本号、没有适合本机的安装包、无法连接、GitHub 暂时拒绝请求（403/429），
   或这个构建不能自动更新；
2. “下载 v…”：Windows 由 electron-updater 下载 `.exe`，macOS 由自有链路下载 zip；都必须通过 SHA-512；
3. “退出并安装 v…”：有未保存的草稿时先询问。Windows 静默运行安装器（不再出现向导）并重启；macOS 解压、替换 `.app` 并重启，失败时恢复旧版。

状态机：`idle → checking → available → downloading → downloaded → installing / error`，`error` 带 `problem`
说明原因。代码在 `src/desktop/main/update/`。

本地模拟：`node scripts/update-feed-server.mjs <目录> 8099`，然后带
`COOLTO_UPDATE_FEED_URL=http://127.0.0.1:8099` 启动应用；`scripts/update-smoke.mjs` 可按步骤驱动。该服务器也按
GitHub 的地址格式应答，说明在文件头部。

### 10.3 发布流程（GitHub Actions）

1. **版本号**：`npm version <新版本号> --no-git-tag-version`。它同时修改 `package.json` 和 `package-lock.json`，
   新版本号必须高于最后一个已发布的版本。
2. **更新记录**：把 `CHANGELOG.md` 的 `## [未发布]` 改成 `## [<新版本号>] - <日期>`，上面再加一个空的 `## [未发布]`。
   这一节会成为 Release 的说明。
3. **自查并合入**：`git fetch --tags`，提交后运行 `node scripts/check-release.mjs`，它会说明还缺什么。
   开 PR，等 `Package check` 在两个系统上都通过，合入 `main`。
4. **打 tag**：在合入后的 `main` 上 `git tag v<新版本号>`，再 `git push origin v<新版本号>`。两个构建 workflow 自动开始。
   也可以不打 tag：在 Actions 里从 `main` 手动运行 `Build Windows Release` 和 `Build macOS Release`（同一个提交）。
5. **检查草稿**：两个 workflow 都变绿后，打开 Releases 页面的草稿 `v<新版本号>`。说明里不应再有“还没有上传”；共 12 个文件：
   Windows 3 个（`.exe`、`.exe.blockmap`、`latest.yml`），macOS 9 个（两个 `.dmg`、两个 `.zip`、各自的 `.blockmap`、
   `latest-mac.yml`）。下载安装包，在一台电脑上装一次。
6. **发布**：不勾选 “Set as a pre-release”，点 Publish release。发布后应用才能找到新版本；用旧版的“检查更新”确认一次。

草稿只有维护者看得到，发布前都可以重来：删除草稿（和 tag），修好后从第 1 步或第 4 步再开始。workflow 只用内置
`GITHUB_TOKEN`，不需要任何 secret。失败时，运行页面顶部的红色提示写明原因；网络问题可以直接 “Re-run failed jobs”，
已上传的文件会被替换，手写的说明会保留。

版本号不高于已发布版本、tag 或锁文件不一致、更新记录缺少这一版、草稿属于另一个提交时，workflow 会在打包前停下并说明原因。
已发布的版本不要替换文件，应提升版本号。

`Deploy Homepage` 与桌面端发布无关：它构建 `HomePage-Web` 分支的官网并部署到旧服务器，只有配置了
`RELEASE_SERVER_*` 才运行。它默认从服务器的 `latest.yml` 读版本号，而该文件不再更新；运行时请填写
`release-version`，并确认官网的下载链接指向存在的文件。

### 10.4 分支保护（2026-08-15 起，旧私有仓库）

以下分支全部启用 GitHub branch protection：**禁止直接推送（含管理员），
代码必须通过 Pull Request 合入**（approvals 数 0，即只要求 MR 形式；如需
强制 review 再调 `required_approving_review_count`）。同时禁止 force push
与分支删除。

- `cv-agent`：`main`（api-service CI）、`credit-api-main`（credit CI）、
  `admin`（admin CI）
- `cv_agent_frontend`：`main`（workflow 定义）、`app`（桌面端构建源）

注意：分支保护生效后，**CI 的 workflow 文件本身也走 MR 合入**；服务器端
部署脚本（/usr/local/bin/cv-agent-deploy 等）由 CI 调用，不在此列。

### 10.5 已验证基线（2026-08-15）

- Windows 端到端更新实测通过：0.1.3 已装客户端 → 手动检查 → 自动下载 0.1.4
  （130MB，sha512 校验）→ `quitAndInstall` 静默安装 → 新实例自动重启，
  版本 0.1.4。app.asar 版本校验一致。
- 更新检查：`https://home.coolto.com.cn/downloads/latest.yml` 公网可访问。

### 10.7 已验证基线（2026-08-15，0.1.10 发布）

- 发布源：PR #19 → `app` 分支 → `Build Windows Release`（win-release.yml，
  5m48s success）+ `Build macOS Release`（mac-release.yml，4m53s success）。
- 发布前本地 `npm run check` 全绿：474 tests passed / 0 failed、双 typecheck、
  双构建、resume-template 同步、source-lines 623 文件 ≤250 行。
- Windows 产物（CI 真实安装 + bootstrap + 卸载验证通过）：
  - `Coolto-0.1.10-x64.exe`，135,769,405 bytes；
  - SHA-256 由 CI 验证，latest.yml sha512：
    `tTGAWvyVltZ139Ev8BoNgUIZa1tzAS/gvamSbuwXpqjIPHodmf+YfcYpmzCTNp1WjCXGN9JV/q8Y0ys582gMmg==`；
  - Authenticode：NotSigned（与历史一致）。
- macOS 产物（CI verify release hardening all archs 通过）：
  - `Coolto-0.1.10-mac.zip`（190,253,348 B，sha512
    `DEhjz4d/1XFgwKXb6tjABP81x/D2K/c+BfNG2PETQps1Mt0y6Jv9hukfWCjKz79mF1vgl0XlxzLY0L0VCZ/4Ow==`）、
    `Coolto-0.1.10-arm64-mac.zip`（186,693,741 B，sha512
    `zw8Q0sI9j8fe5LTkaEXL4fwI9w0Wi/SQWdgOdPjKa8g1rf5KK043y6pbExf3CN1me6f+RbbxLTeJ3Ssy0MsQ1A==`）；
  - 另含 x64/arm64 两个 DMG（官网下载）；ad-hoc 签名，未 notarize。
- 更新源：生产 `https://home.coolto.com.cn/downloads/`，latest.yml /
  latest-mac.yml 均已指向 0.1.10，公网可访问。
- 本版功能：PDF 坐标布局解析（双栏/行聚类）、附件进消息（元数据持久化 +
  消息流附件卡片 + 实时状态）、带附件发送自动注入解析提示。

### 10.8 已验证基线（2026-08-19，0.1.19 发布）

- 发布源：PR #42（应用与 0.1.19 升版）及 PR #43（Windows CI 冷启动门禁）均已合入受保护 `app`。
  macOS workflow `32255120066` 成功（5m46s）；Windows 首次 run `32255116143` 被旧 10 秒 bootstrap
  窗口正确阻止上传，增强门禁后的 run `32256080004` 成功（7m07s）。
- Windows CI：NSIS、ASAR/Fuses hardening、隔离安装、protected Main marker、CDP Renderer、持续健康、
  卸载清理和服务器上传全部通过。公网 `Coolto-0.1.19-x64.exe` 为 133,082,942 bytes，SHA-256
  `CA3F310FF09AB367701EA1B59218FB431C74672AD82776B37CE9C91F014F4F60`；仍为 NotSigned。
- macOS CI：x64/arm64 分包，两个 `.app` 均为 Main loader 1,097 bytes、payload 1,004,614 bytes、
  native 764,144 bytes、Fuses verified；`coolto-core.node` 继续跳过签名，entitlements 保留 JIT 与
  library-validation 例外。产物仍为 ad-hoc signing、未 notarize：
  - Intel ZIP 188,321,785 bytes，SHA-256
    `8F16587902898D53AB49278AAD0A30F43D35A1907F0D13F6EAC9688B7B092186`；
  - Apple Silicon ZIP 184,762,178 bytes，SHA-256
    `44A38504A44840CC4504727F97BA983D59B2D4733D49CF482BC76C5B9C0B1FF2`；
  - Intel DMG 191,207,109 bytes，SHA-256
    `355112EA529E12A94DE5DEEC29184F5E34DD312B8D9226A7AD1AFF6F2C5BBDD6`；
  - Apple Silicon DMG 187,707,925 bytes，SHA-256
    `DF7301120F555F7F1D5B98B5AB4DE99271F415879AF5E7F53186EC1C9AC83C8B`。
- 公网 `latest.yml` / `latest-mac.yml` 均为 0.1.19；五个文件无 query URL 均返回 HTTP 200，下载页同时
  指向 0.1.19 Windows、Intel macOS 与 Apple Silicon macOS。五个文件已从公网完整流式读取，字节数、
  feed SHA-512 全部匹配，并独立计算上述 SHA-256，不只依赖 CI 或 HEAD。

### 10.9 已验证基线（2026-08-20，0.1.20 发布）

- 发布源：PR #45 已合入受保护 `app`，merge commit 为
  `2e8321a64af6007cc15c0a11e3fc8668267dda8a`；版本来自 `package.json` 的 0.1.20。
- Windows workflow `32285016195` 成功（7m29s）：Rust native 构建与 3/3 测试、protected desktop
  bundle、NSIS、release hardening、真实安装/bootstrap 持续健康、卸载及上传全部通过。payload 为
  1,004,614 bytes，native 为 262,144 bytes，fuses 校验通过；签名状态仍为 NotSigned。
- macOS workflow `32285771060` 成功（6m08s）：x64/arm64 native、universal protected bundle、
  双架构 ZIP/DMG、release hardening 与上传全部通过。两端 payload 均为 1,004,614 bytes，native 均为
  764,144 bytes，fuses 校验通过；签名为 ad-hoc（identity `-`），notarization 明确跳过。
- 下载页 workflow `32286395278` 成功；公网 `latest.yml` / `latest-mac.yml` 均为 0.1.20，下载页同时
  提供 Windows、macOS Intel 与 Apple Silicon。五个文件从公网完整流式读取后均返回 HTTP 200，精确字节数与
  feed SHA-512 匹配；独立 SHA-256 为：Windows EXE
  `4C0498533452384B15B6043EC49457342969FC57AF7A675BA48A1A804F84F876`，Intel ZIP
  `134FE2FD34F5D35CF8B77B1FA327787824E7B48623454845854BB41378FB6CF9`，ARM64 ZIP
  `4833CAEE80438E4053DEA549AC6B6CE5B211AFD55B2E8EFBC1EA691ADF907E5E`，Intel DMG
  `87DE0D41F1F76C7E67BC511941B0AF0C13F8B0CC836A4AA38AA99FC66AE628CB`，ARM64 DMG
  `5799A4A5F905A3EDD74B3F124E58771040D9705AB58764965FB6A612640AF967`。

### 10.10 已验证基线（2026-08-31，0.1.21 发布）

- 发布源：PR #47 已合入受保护 `app`，merge commit 为
  `49a672f11e75cdf603a5bcca4e5c664c74919f52`；版本来自 `package.json` 的 0.1.21。合并前清理了
  误提交的 `node_modules 2/` 副本与 Finder 元数据差异，并固定模板快照 LF 检出规则。
- 发布前本地 `npm run check` 全绿：984 个源文件满足不超过 250 行，875 项测试中 873 通过、2 项
  macOS-only 跳过、0 失败，双 typecheck 与 Node/Electron production build 通过；npm 官方源生产依赖
  审计为 0 漏洞。Electron 补充验收通过：Resume Renderer/PDF、Agent Harness 16/16、Browser Agent
  33/33、AgentTasks UI 16/16（含深色、键盘焦点与 200% 缩放）。
- Windows workflow `33323011984` 成功（7m09s）：Rust native 3/3、protected desktop bundle、NSIS、
  release hardening、真实安装/bootstrap 持续健康、卸载与上传全部通过；payload 为 1,305,960 bytes，
  native 为 266,240 bytes，fuses verified。公网 EXE 的 Authenticode 仍为 NotSigned。
- macOS workflow `33323014006` 成功（5m17s）：x64/arm64 native、双架构 ZIP/DMG、两端 release
  hardening 与上传全部通过；两端 payload 均为 1,305,960 bytes，native 均为 764,176 bytes，fuses
  verified；签名为 ad-hoc（identity `-`），notarization 明确跳过。
- 官网 workflow `33323401465` 成功；公网 `latest.yml` / `latest-mac.yml`、下载页与官网 bundle 均为
  0.1.21。五个公网文件均完成无 query URL 的全字节下载，精确字节数与 feed SHA-512 全部匹配；独立
  SHA-256 为：Windows EXE 133,409,772 bytes，
  `FA522E3A1D928666DFAF5138B6E442A20BB3FBF8C4CF8E2AFC5F3135182960F8`；Intel ZIP 188,654,472 bytes，
  `3DB9FF3AEB62FE717F6694D35D82EF81E046DC3877D6C8D9DD0F7FF6BB1C36AB`；Apple Silicon ZIP
  185,094,869 bytes，`0CAF719B2833C3CD0EC67D629DFD8AC9D9604219F4EC28A94CEDD7FF9AFF68B4`；Intel DMG
  191,535,684 bytes，`091D4DF09DD73C00BEC9E0C41C442B33504A9588B21CAC52105F877C1CA0FE79`；Apple Silicon
  DMG 188,019,911 bytes，`A329BF5EEBFD012E35BE05BF9F7CB93D67B6DCDEAFFEE78346C5652C106B6A92`。
- 非阻塞维护项：Actions 提示 `actions/checkout@v4` / `setup-node@v4` 仍声明 Node 20；官网部署日志出现
  一次 `bash: -c: option requires an argument`，但 workflow、备份、标题 smoke、公开 bundle 0.1.21
  与下载链路均已独立验证成功，后续应单独修正 workflow 引用和 SSH shell quoting。

### 10.11 已验证基线（2026-08-31，0.1.22 发布）

- 发布源：远端 `Draft-编辑` 只有一个相对旧基线的新提交 `c6dd8704`。在独立 worktree 中从最新
  `origin/app` 创建 `codex/integrate-draft-editor-0.1.22`，只 cherry-pick 为 `1ea868c`；PR #49 合入
  受保护 `app`，merge commit 为 `4810bd4198962a6958c8216db9213a1915460bd3`。版本升至 0.1.22。
- fresh worktree 的第一次 `check:resume-template` 正确失败：`.gitattributes` 已强制模板快照 LF，但
  `source-lock.json` 仍记录旧 CRLF 哈希。锁条目修正为实际 LF 哈希 `72a681...` / 5,562 bytes 后，
  模板内容不变且全量门禁重跑通过。
- 发布前 npm 官方源生产依赖审计为 0 漏洞；`npm run check` 全绿：991 个源文件均不超过 250 行，
  881 项测试中 879 通过、2 项 macOS-only 跳过、0 失败，双 typecheck 与 Node/Electron production
  build 通过。新增会话关联定向回归 14/14；真实 Electron demo 验证旧对话保留、取消无副作用、新建
  空白对话继续绑定同一 ResumeDraft、200% 缩放与键盘焦点通过；Resume Renderer/PDF QA 通过。
- Windows workflow `33379761238` 成功（8m40s）：Rust native 3/3、protected desktop bundle、NSIS、
  release hardening、真实安装/bootstrap 持续健康、卸载与上传通过；payload 1,307,611 bytes，native
  266,240 bytes，fuses verified。公网 EXE 的 Authenticode 为 NotSigned。
- macOS workflow `33379765535` 成功（5m17s）：x64/arm64 native、双架构 ZIP/DMG、两端 hardening
  与上传通过；两端 payload 均为 1,307,611 bytes，native 均为 764,176 bytes，fuses verified；
  签名仍为 ad-hoc（identity `-`），notarization 明确跳过。
- Homepage workflow `33380499079` 成功，检出 `HomePage-Web@85e6fa70`，公开 bundle
  `index-B1aalGiC.js` 为 317,213 bytes、SHA-256
  `EF3E3315C27CD9E042613D62B4F9EEDD5D211B0FEE77B77E6F2064A0DB710D77`，包含 0.1.22；服务器备份为
  `website-dist.bak-ci-20260831-180215`。
- 公网 `latest.yml`、`latest-mac.yml` 和下载页均为 0.1.22。五个文件已完成无 query URL 的全字节下载，
  精确字节数与 feed SHA-512 全部匹配；独立 SHA-256：Windows EXE 133,411,924 bytes，
  `9AAAB20BEB0752F700CDC4E030122419D09BD15C81A10CA50FB5EDACF2DBFE73`；Intel ZIP 188,658,007 bytes，
  `D594B22D9E53334995012DFB33B6047A025D520755F60C1BBDB0E7FC14D1DAE3`；Apple Silicon ZIP
  185,098,399 bytes，`9748B979ED98BDAD6C2F01D73633F58827F2C9A0AB304AEBC7EF6B861A2BA76A`；Intel DMG
  191,530,287 bytes，`00070CB8D5861FFA13030BF856BB7B8B04CDA2BDC59CCD2C48FF0A3CE0ADB678`；Apple Silicon
  DMG 188,045,307 bytes，`B3937E27A92E177DE0FAECA50ABAA20B3228352F5E1F1A1F0AA81C7E346DE112`。
- 非阻塞维护项不变：Actions Node 20 弃用提醒、Homepage SSH `bash -c` quoting 警告；两者未阻断
  workflow、备份、标题 smoke、公开 bundle 或下载链路的独立验证。

### 10.12 已验证基线（2026-08-31，0.1.23 Browser Enhance 发布）

- 发布源：Browser Enhance BE0–BE7 在本地合入最新 `origin/app` 0.1.22，并逐字段解决 ConversationStore、
  Preload、ChatHeaderHost、App shell、Resume workspace 与 Conversation 类型冲突；`npm run check` 全绿后，
  PR #51 合入受保护 `app`，merge commit 为 `138aec5c1aaf46f7e5f8d0dd4ef0572c9bc84759`，版本升至 0.1.23。
- 首轮 macOS workflow `33383248866` 在 `native:build:mac` 正确发现 `calendar.rs` 的 macOS-only Rust
  语法错误，未进入打包/上传；同期 Windows workflow `33383246087` 在 native build 阶段主动取消，同样未打包/
  上传，避免同版本不同 app SHA。修复显式 unsafe 边界和 null guard 后由 PR #52 合入，最终 app commit 为
  `38a813ef6604367cb26be418413956a3fc0454a6`。
- 发布前本地 `npm run check` 全绿：1162 个源文件均不超过 250 行，1102 项测试中 1100 通过、2 项平台跳过、
  0 失败，Node/Preload/Vue typecheck、Node/Electron production build 和 5 个 sandbox preload 门禁通过；
  `cargo check --manifest-path native/coolto-core/Cargo.toml` 通过。
- Windows workflow `33383594280` 成功：Rust native 3/3、protected Main、NSIS、release hardening、真实安装/
  bootstrap/Renderer 持续健康与卸载清理、服务器上传全部通过；payload 1,487,651 bytes，native 276,992 bytes，
  Fuses verified，Authenticode 仍为 NotSigned。
- macOS workflow `33383597930` 成功：x64/arm64 native、双架构 ZIP/DMG、两端 release hardening 和服务器上传
  通过；两端 payload 均为 1,487,651 bytes，native 均为 817,200 bytes，Fuses verified；签名 identity `-`
  （ad-hoc），notarization 明确跳过。
- Homepage workflow `33384212066` 成功；公开 bundle `index-DWLWSd2r.js` 为 312,552 bytes并包含 0.1.23
  及 Windows/macOS 下载地址。公网 `latest.yml`、`latest-mac.yml` 和下载页均为 0.1.23；五个文件完成无
  query URL 全字节下载，尺寸与 feed SHA-512 全部匹配，独立 SHA-256：Windows EXE 133,625,894 bytes，
  `5CB39197513B4DA5E83B58A7F46B5218C40A5AA696014D7CE954880A4064376B`；Intel ZIP 188,903,390 bytes，
  `582B3508E93759B26A652C397F9C2399AA115E3729E396CAFC02D3321351DFFE`；Apple Silicon ZIP
  185,343,119 bytes，`4F273493A978065D1497290F2CCC3649E6C2F2F64D2C0E38C9E4276AD53FCB8D`；Intel DMG
  191,798,942 bytes，`0AF5C9F242B7FDE244EE4243425A125707F0D5172559373D79AEB2151717AF90`；Apple Silicon
  DMG 188,246,140 bytes，`E3EC3F964E191467ED9BE2472CFF54CB75F71098B4468FFE6828FDEA36652749`。
- 本次发布完成不替代 BSF5 的真实登录/OTP/CAPTCHA/NVDA、BE6 EventKit 真机 CRUD/TCC 或 BE8 真实账号、
  长任务、断网与跨账号验收；这些门禁继续保持未完成。

### 10.13 已验证基线（2026-08-31，0.1.24 Windows 启动热修复）

- 0.1.23 在真实 Windows 更新后可稳定复现“进程存活但窗口不显示”：主进程打印
  `COOLTO_MAIN_BOOTSTRAP_READY` 后抛出 `TypeError: n.onSyncSettled is not a function`，CDP 只有空白
  page 且没有 Renderer 进程。根因是合并时仍按旧参数顺序调用 `registerAuthIpc`，遗漏 `BrowserWindow`，
  导致认证同步监听在 `loadFile` 前异步拒绝；不是用户数据损坏，也没有 WER/崩溃转储。
- 同时修正了误报绿灯的 Windows 发布门禁：installer/unpacked verifier 现在必须观察到 `file:` Renderer
  target，并把 `UnhandledPromiseRejection`/`uncaught exception` stderr 视为失败；只看到早期 bootstrap
  marker、空白 CDP page 或存活主进程不再算健康。新增静态回归用例冻结 IPC 参数和验证器合同。
- 版本升至 0.1.24；发布前 `npm run check` 全绿：1163 个源文件均不超过 250 行，1107 项测试中
  1105 通过、2 项平台跳过、0 失败，Node/Preload/Vue typecheck、Node/Electron production build 与
  5 个 sandbox preload 门禁通过。PR #54 合入受保护 `app`，最终 app commit 为
  `de2ccad067fb452e9780351a27816b1d4d26643b`。
- Windows workflow `33397416366` 成功，包含真实安装、非空 `file:` Renderer、无未处理拒绝、持续存活和
  卸载；macOS workflow `33397420925` 成功完成 x64/arm64 ZIP/DMG 与两端 hardening；Homepage workflow
  `33398159448` 成功并从 0.1.24 feed 重新生成下载地址。
- 公网 `latest.yml`/`latest-mac.yml` 均为 0.1.24；五个文件完成无 query URL 全字节下载，尺寸与 feed
  SHA-512 全部匹配，独立 SHA-256：Windows EXE 133,626,471 bytes，
  `E31B366F2D8F66BB534244292B4971F4FEDE97B08383D0B59C7A1139B5D0338A`；Intel ZIP 188,903,280 bytes，
  `431F6769C917282B4455FAF292206E36E2F88A99AA6AB3ED5BF70CB723B3E315`；Apple Silicon ZIP
  185,343,011 bytes，`BB05FC57FC42E275943C991A186C13F118EB3DAC0C050C2FE27A3D6447DEF588`；Intel DMG
  191,799,181 bytes，`F2BE2C89F3624A51FFF2FE7F5187EA09BC160B5454117E2A81F2B5EF953131AE`；Apple Silicon
  DMG 188,246,322 bytes，`5269DDCE260D52731EF288D341C74EF649AEF8665595909119553BF1995216AD`。
- 同一台真实 Windows 已将 0.1.24 覆盖安装到原目录并以既有 userData 启动：存在 Renderer 进程，CDP
  页面为安装包内 `file:///.../out/renderer/index.html`，UI Automation 报告主窗口 `IsOffscreen=false`、
  `IsEnabled=true`。官网 EXE 曾在浏览器下载历史中显示 `Virus scan failed`；同时间窗 Defender 日志只有
  扫描未完成事件而无恶意软件检出，随后对公网同一哈希文件直接扫描结果为 `found no threats`。Windows
  产物仍为 NotSigned；浏览器/SmartScreen 的普遍信誉风险只能由正式 Authenticode 证书解决，不能以关闭
  安全扫描或修改响应头代替。
- 本次热修复不替代 BSF5、BE6 或 BE8 的任何延期真实验收，Roadmap 阶段状态保持不变。

### 10.14 已验证基线（2026-09-01，0.1.25 Onboarding Browser Demo 修复）

- 发布源：固定 onboarding `data:text/html` 页面改走受控宿主内部首屏入口，外部导航继续只允许 HTTP(S)，
  并按本次新建 tab ID 等待/重新选中目标页；版本升至 0.1.25。PR #56 合入受保护 `app`，merge commit 为
  `536b94c8889cc4df9c6c5f21aa2cff61b5e8e9d3`。
- 干净发布 worktree 从最新 `origin/app` 建立；npm 官方源生产依赖审计为 0 漏洞。`npm run check` 全绿：
  1163 个源文件均不超过 250 行，1105 项测试中 1103 通过、2 项平台跳过、0 失败，Node/Preload/Vue
  typecheck、Node/Electron production build 与 5 个 sandbox preload 门禁通过。隔离真实 Electron 已完成
  本地示例页加载、姓名/邮箱/所在地填写和固定临时 PDF 上传。
- 本地 Windows `npm run package:win` 全链通过：Rust 3/3、protected Main、NSIS、release hardening、
  真实隔离安装/bootstrap/Renderer 持续健康和卸载清理；本地产物因随机保护密钥与 CI 产物哈希不同，未上传。
- Windows workflow `33413148077` 成功（6m57s）：payload 1,488,137 bytes、native 276,992 bytes、
  Fuses verified，真实安装器验收与服务器上传通过。公网 EXE 的 Authenticode 实测仍为 NotSigned。
- macOS workflow `33413154022` 成功（5m08s）：Intel/Apple Silicon 两端 payload 均为 1,488,137 bytes、
  native 均为 817,200 bytes、Fuses verified；identity `-`（ad-hoc），日志明确跳过 notarization。
- Homepage workflow `33414446619` 成功（26s）；公开 bundle `index-R_GDtnet.js` 为 317,213 bytes，SHA-256
  `0CCFAF2D8EE7206DDD9A7A5A5FF4BD041D0BA4126E4D4960CDFBD7A6A8192FC6`，包含 0.1.25 和 Windows、
  macOS Intel、Apple Silicon 下载地址。
- 公网 `latest.yml`、`latest-mac.yml` 和下载页均为 0.1.25。五个文件完成无 query URL 全字节下载，尺寸与
  feed SHA-512 全部匹配；独立 SHA-256：Windows EXE 133,627,085 bytes，
  `2DFC3D5F3174E9A417DEA489881983B0F2309C6EB6757FAB7BF267094B81AE8F`；Intel ZIP 188,903,407 bytes，
  `AB561C3854529D9480168BCED2C410A60244D2F76372B4383DEAFBD45B59CE01`；Apple Silicon ZIP
  185,343,146 bytes，`6288EBB9BF6893D9ED9E73D846992655D12C47D9CDCFFB8009039A01C75B559C`；Intel DMG
  191,799,892 bytes，`4FB8688BF7930E8966E5D0378E48E41E80AC56F7F05A2822F3C1FC72A7EBC27F`；Apple Silicon
  DMG 188,246,848 bytes，`77592FAD382ECE113035292D02564781DBA828DEF06B7DF1CC77D111C0FBA8D4`。
- Actions 仍提示 `actions/checkout@v4` / `setup-node@v4` 的 Node 20 弃用警告；未阻断本次构建、验收、上传或
  公网独立验证。本次发布不替代 BSF5、BE6、BE8 的延期真实验收，Roadmap 阶段状态不变。

### 10.15 已验证基线（2026-09-02，0.1.26 Experience/Calendar 修复）

- 发布源从 `origin/app@8ce5f81` 的独立干净 worktree 建立，只集成 `4ce6851` 与 `07f51f5`；公网
  Win/mac feed 在改版本前均为 0.1.25，故新版本使用 0.1.26，未覆盖已发布版本。
- npm 官方源生产依赖审计为 0 漏洞；`npm run check` 通过：1169 个源文件均不超过 250 行，1121 项测试中
  1119 通过、2 项平台跳过、0 失败，Node/Preload/Vue typecheck、Node/Electron production build 与
  5 个 sandbox preload 门禁通过。
- 本地 Windows `npm run package:win` 全链通过：Rust 3/3、protected Main、NSIS、release hardening、
  真实隔离安装、`COOLTO_MAIN_BOOTSTRAP_READY`、非空 Renderer 持续健康、进程树终止与卸载清理均完成。
  本地 EXE 为 135,157,313 bytes，SHA-256
  `B46DC3977140FA6D87315D7DD21FBE57EE2D510E3D8C129B18F89C563AEAB9DC`；Main loader 1,097 bytes、
  payload 1,494,655 bytes、native 272,896 bytes、Fuses verified；Authenticode 实测 `NotSigned`。
- 该本地产物只用于发布前验收，未上传；PR #58 合入受保护 `app`，release merge commit 为
  `84ab255a1a86efae3bcebe584dbaa40934047245`。Windows workflow `33527128929` 成功（7m12s）：
  payload 1,494,655 bytes、native 276,992 bytes、Fuses verified，真实安装器 bootstrap/非空 Renderer/
  持续健康/卸载和服务器上传全部通过。公网 EXE 的 Authenticode 实测仍为 `NotSigned`。
- macOS workflow `33527135094` 成功（5m55s）：Intel/Apple Silicon 两端 payload 均为 1,494,655 bytes、
  native 均为 817,200 bytes、Fuses verified；配置仍为 identity `-`（ad-hoc），日志明确跳过 notarization。
- Homepage 首轮 run `33527954468` 正确在旧 `arm64-mac.zip` 门禁失败、未部署。官网源码实际使用
  `arm64.dmg`/`x64.dmg`；PR #59 将门禁对齐三类真实下载模板并以 merge commit
  `a75bca1a20c89c90215482737be42d97f3400bbf` 合入，第二轮 run `33529553999` 成功部署。
  公网 bundle `index-BMcqb4Kv.js` 为 317,213 bytes，SHA-256
  `2A789C84DED7E814F089E52C3029E8EA87FD4FDCD5B08FC20D08C6D5530A73A4`，包含 0.1.26 与 Win/mac 下载模板。
- 公网 `latest.yml`、`latest-mac.yml` 和下载页均为 0.1.26。五个文件完成无 query URL 全字节下载，
  精确尺寸与 feed SHA-512 全部匹配；独立 SHA-256：Windows EXE 133,634,010 bytes，
  `809DDCF7ED8044DCA0138136FE6784653FD5C87A146566B3B4874288A37004CD`；Intel ZIP 188,910,000 bytes，
  `70916CE259E358498E70B576E537800252BFC91839362FE2448423D9B45A6A92`；Apple Silicon ZIP
  185,349,731 bytes，`C429FC4E83C70B20C6037E4226428C1D4CBA0B9D310B8D1B610205EB638D26F4`；Intel DMG
  191,823,454 bytes，`4478CD5F192D56E4AF409146D3493A509BDC97A51B582F34120ADCA9A6BA0765`；Apple Silicon DMG
  188,262,969 bytes，`72B7B956568B2E7DCA9951C57C6165DE0338EF13AD1866B2DBE30B9392293638`。
- Actions 仍提示 checkout/setup-node 的 Node 20 弃用警告；未阻断构建。0.1.26 完成跨平台构建和公网分发，
  但不替代 macOS 13 Rosetta 卡片点击、原反馈教育附件、真实模型拆分审批、BE6 EventKit CRUD/TCC 或
  BSF5/BE8 延期验收；这些真实场景仍不能由 CI/Windows 证据冒充完成。
- 2026-09-08 补充失败证据：公网 0.1.26 ARM64 ZIP 在真实 macOS 首次引导第 5 步点击 Nova Labs 投递卡片
  时稳定 `EXC_BAD_ACCESS/SIGSEGV`；前四步和 Browser Shell 填写通过。投递详情挂载会立即调用
  `calendarAuthorizationStatus()`，该发布 `.node` 的同一导出在独立 Node 进程中也稳定退出 139。LLDB
  定位 native bridge 从 `coolto_calendar_authorization_status` 跳到 `0x0`，`nm` 证明 Objective-C
  `@available(macOS 14.0, *)` 生成的 `___isPlatformVersionAtLeast` 仍为 dynamic lookup；`build.rs` 手工
  编译/归档 bridge 后没有把对应 clang runtime helper 链入最终 Rust/N-API 模块。临时提供该符号后，同一
  二进制正常返回 `not_determined`。因此 0.1.26 的 macOS 构建/签名/哈希/Fuses 证据仍成立，但不能证明
  EventKit 运行时健康；后续门禁必须实际调用 Calendar native exports，并覆盖投递详情打开和权限请求。
  本轮只诊断和写回，未修复、打包、commit、push、上传或发版。
- 同轮源码修复与本地 ARM64 回归：native build 显式从 clang resource directory 链入
  `libclang_rt.osx.a`；新增 verifier 对 ARM64/x86_64/Universal 每个 slice 拒绝未解析的
  `___isPlatformVersionAtLeast`，并在宿主架构隔离调用 `calendarAuthorizationStatus()`。同一 verifier 已接入
  `build-native-core.mjs` 和 `verify-release-hardening.mjs`。旧发布模块先稳定失败，修复后 ARM64/Universal
  返回 `not_determined`、x86_64 undefined-symbol 审计通过、Rust 3/3；`npm run check` 为 1122/1122
  tests、1169 个源文件 ≤250 行、双 typecheck、双 production build 与 sandbox preload 全绿。真实本地
  ARM64 app hardening/Fuses/deep codesign 通过，使用隔离登录会话重放首次引导后，原崩溃的 Nova Labs 投递
  卡片可正常展开详情且进程持续健康。DMG 173,372,969 bytes，SHA-256
  `DEDC56CA1199240AC9EB95E9A0CD01C11F83E1952B8658107C34122DD7AE1914`；仍为 ad-hoc、未 notarize，且为
  同版本随机密钥本地验证产物，不得上传或发布。x64 Bundle、TCC 权限弹窗和 Calendar CRUD 尚未实测，
  不得据此把 BE6 或正式发布标为完成。用户随后授权在新建且远程不存在的
  `codex/fix-macos-calendar-crash-20260908` 分支提交并推送本修复；不覆盖既有分支，且排除用户原有
  `.DS_Store` 修改。

### 10.6 运维注意事项（坑）

- **Windows GitHub runner 冷启动不能用固定 10 秒 marker 窗口。** 0.1.19 首次 Windows CI 已通过
  NSIS 与 release hardening，但安装后主进程仍存活、无 stdout/stderr 时，在 10 秒窗口内未输出
  `COOLTO_MAIN_BOOTSTRAP_READY`，门禁正确阻止上传；同一版本本地完整安装验证通过。验证器现允许最多
  30 秒冷启动，同时新增随机本地 CDP 端口并强制要求 bootstrap marker、真实 page target 与随后 3 秒
  持续存活，不能把延长等待退化为仅看进程不退出。

- **macOS 0.1.12：`coolto-core.node` 必须跳过签名（signIgnore）。**
  osx-sign 会签名 app 内所有 Mach-O（含 extraResources 的 `.node`），
  签名改写字节后与 protect 阶段嵌入 loader 的 SHA-256 不一致，运行时抛
  「原生保护模块完整性校验失败」。`mac.signIgnore: ["coolto-core\\.node$"]`
  让模块保持字节不变；`disable-library-validation` 允许其未签名加载。
  修改 protect/打包链路后，必须下载产物解包实证 loader hash 与
  `Resources/native/coolto-core.node` hash 一致，再交付真机。
- **macOS 启动即崩（0.1.8/0.1.10）根因：entitlements 缺 `allow-jit`。**
  `build/entitlements.mac.plist` 在 0.1.11 之前只有 `disable-library-validation`。
  ad-hoc + hardened runtime 下 V8 无法分配 JIT 内存，`v8::Isolate::Initialize`
  确定性 `EXC_BREAKPOINT`，业务代码未执行即崩。CI 的 verify 只查文件结构，
  不真实启动，因此长期未被发现。0.1.11 起加入 `allow-jit` +
  `allow-unsigned-executable-memory`；**修改 entitlements 后必须在真机启动验证**，
  不能只依赖 CI success。
- 改 Caddyfile 后必须 `docker compose up -d --force-recreate caddy`：bind mount
  单文件被 `install` 替换（新 inode）后，容器仍读旧文件；`caddy reload` 读到的
  也是旧挂载。重建容器才重新挂载。
- `package:win` 里的 `verify:installer:win` 会真实安装并**卸载**目标版本——
  不要在验证更新链路期间重新打包（会把已装实例删掉）。
- `latest.yml` 里 `releaseDate` 由 electron-builder 生成；覆盖上传时保持
  exe/sha512/blockmap 三者一致，否则 electron-updater 校验失败。
