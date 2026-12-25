# 招聘站点与搜岗来源支持边界

本文档描述本仓库**当前代码**对招聘站点与搜岗来源的支持边界，与
`src/browser/recruiting-site-policy.ts` 及 Job Scout 实现保持一致。

**禁止**将下列内容表述为「稳定全自动投递」或「已正式支持生产投递」。真实站点提交仍须按站点逐域验收；登录、OTP、CAPTCHA、法律声明与敏感问题必须由用户接管。

## 1. Job Scout 搜岗来源（不是已 verified 投递站点）

| 来源 | 角色 | 说明 |
|------|------|------|
| **Greenhouse** | Job Scout API 搜岗 | 通过 Greenhouse Job Board API 拉取公开职位列表，供搜索、去重、匹配与 Shortlist。 |
| **Lever** | Job Scout API 搜岗 | 通过 Lever Postings API 拉取公开职位列表，用途同上。 |
| **Ashby、SmartRecruiters、Workday、Workable、Recruitee、Personio、Teamtailor、Moka** | 公司招聘页搜岗 | 读取一家公司公开的在招岗位，用于「关注的公司」和以前建好的自动找岗任务（现在不能再新建这类任务）。Moka 上不少公司只允许自己的服务器读取，这时提示用户自己打开网页。 |
| **腾讯、滴滴、百度、国家大学生就业服务平台、Workable 全站、Himalayas、Jobicy、香港政府职位** | 「搜索岗位」页 | 只发送关键词和城市，由本机直接读取，不经过模型。 |

以上来源在 2026-12-24 用真实请求读过一遍，之后可用 `npm run qa:job-sources` 复查。Greenhouse / Lever 等在本产品中是 **Job Scout 的授权搜岗来源**，用于发现与整理岗位线索。它们**不是** `recruiting-site-policy.ts` 中的 `verified` 投递站点，也**不得**写成已验收的一键投递目标。

各来源的已知限制（同日核对）：

- 百度每次搜索只看得到前 10 个（校招/实习两页共 20 个），界面已写明。
- Workday 的公开列表要用 POST，没有用真实请求验证过，只用样本测过。核对其他来源时有两次对百度的只读请求用了 POST。
- 国聘、拉勾没有接入。

「搜索岗位」页另给 BOSS 直聘、智联、前程无忧、猎聘、牛客、实习僧、LinkedIn、JobsDB、Indeed 各一个按钮，只是在内置浏览器里打开带关键词的搜索页，不代读、不代投，登录和投递由用户完成。打开情况（不是站点支持结论）：内置浏览器里只实际打开过猎聘；无界面 Edge 里前程无忧、LinkedIn、牛客、实习僧能打开，BOSS 直聘超时，智联、JobsDB、Indeed 出现验证页，没有绕过。

内置浏览器和「添加岗位」能从公开链接读出 Lever、Greenhouse、Ashby、SmartRecruiters、Workable、Workday、Rippling、腾讯招聘的单个岗位，前五种也能读公司的职位列表；Workday 的职位列表页不支持。用 46 个公开招聘链接核对过一次，能读出的有 42 个。「收下岗位」按页面内容识别，BOSS 直聘、猎聘、前程无忧、智联、拉勾、实习僧、LinkedIn、Indeed、Glassdoor 地址里的访问参数会忽略（只有本地测试覆盖，没有逐站实测）。

## 2. 候选招聘站点（`status: candidate`，`verifiedAt: null`）

下列站点在 `RECRUITING_SITE_POLICIES` 中均为 **`candidate`**，且 **`verifiedAt` 为空**：

| siteId | 名称 | 生产 origin（参考） |
|--------|------|---------------------|
| `boss_zhipin` | BOSS 直聘（候选） | `https://www.zhipin.com` |
| `jobsdb_hk` | JobsDB 香港（候选） | `https://hk.jobsdb.com` |
| `linkedin` | LinkedIn（候选） | `https://www.linkedin.com` |

### 候选站点允许叙述的能力

对 `candidate` 站点，运行时仅允许与下列能力相关的叙述与行为（见
`CANDIDATE_ALLOWED_CAPABILITIES`）：

- **read** — 只读观察 / 读取页面信息
- **match** — 与本机经历 / JD 的匹配分析
- **takeover_required** — 需用户接管的表面（登录、OTP、CAPTCHA、法律声明、敏感问题、提交确认等）

填写（fill）、上传（upload）、字段审核（field_review）等**不得**写成候选站点上的稳定能力。Agent 在任何站点上都没有提交工具，提交只能由用户自己点击。即便策略对象上声明了更广的 `capabilities` 列表，未 `verified` 时也不会按已验证站点放行。

### 明确否认

- **不是**已 verified 的正式投递站点。
- **禁止**宣传为稳定全自动投递或已正式支持。
- 密码写入、OTP 代填、CAPTCHA 破解、法律代勾、敏感身份代答、无人值守提交等均为拒绝动作。

所有站点上都一样：「立即沟通」「打招呼」「直聊」「约聊」「微信或电话沟通」「求内推」「Contact」这类联系招聘方的按钮，以及点了就会提交的链接，助手点不了。其他按钮和选项，助手也只点认得出安全的几类，认不出的交给用户（邮箱网站另按只读规则）；这是按规则判断的，只在本地网页上验收过，**不能当作保证**：新写的刁钻页面第一次试时仍有漏过，例如后果只用一句话写在网页上，或点过之后网页自己往看不出用途的地址发请求。「帮我填这张表」和逐项核对只用仿照常见招聘系统的本地网页验收过，没有在任何真实招聘网站上验证，跨域内嵌的申请表可能认不出。

## 3. 文档与产品文案约定

- README、Issue、PR、对外说明提到站点时，须区分「搜岗来源」与「投递站点状态」。
- 新增或升级站点支持时，以更新 `recruiting-site-policy.ts`（含 `status` / `verifiedAt`）为准，并同步修订本文档。
- 有疑问时以本文件与策略源码为准，不以营销措辞为准。
