<!-- 中文或英文都可以 / Chinese or English is fine. 用不到的小节可以删掉。 -->

## 改了什么 / What changed



## 为什么 / Why

关联 Issue / Related issue: #

## 怎么验证 / How it was tested

- [ ] `npm run check` 通过（必须）/ passes (required)
- [ ] 修 bug 时：加了一个在旧代码上会失败的测试 / For a bug fix: added a test that fails on the old code
- [ ] 改了界面或可见行为时：在真实 Electron 里点过一遍（`npm run desktop:dev`）/ For visible changes: tried it in the real app

系统和操作步骤 / OS and steps:

## 需要重点看的地方 / Needs careful review

勾选涉及的项，并说明原因和风险 / Tick what applies and explain the reason and risk:

- [ ] 依赖或 lockfile / Dependencies or the lockfile
- [ ] `scripts/`、打包、更新或 CI / `scripts/`, packaging, updates or CI
- [ ] 审批、数据写入、Key 或凭据 / Approval, data writes, keys or credentials
- [ ] 招聘网站支持范围（需与 `local-docs/site-support-boundary.md` 一致）/ Job site support
- [ ] 新增字体、图片或其他素材（写明来源和许可证，并更新 `THIRD_PARTY_NOTICES.md`）/ New fonts, images or other assets
- [ ] 都不涉及 / None of these

## 提交前确认 / Before you submit

- [ ] 没有包含真实的 Key、Cookie、邮箱、简历内容或本机绝对路径 / No real keys, cookies, email addresses, resume content or absolute local paths
