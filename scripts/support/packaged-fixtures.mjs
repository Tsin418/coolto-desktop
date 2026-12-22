import { createServer } from "node:http";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);

/** An invented person. The strings below are searched for in the profile, where all is encrypted. */
export const PERSON = "陈晓岚";
export const PHONE = "13800000000";
export const EMAIL = "xiaolan.chen@example.com";
export const COURSES = ["数据结构", "操作系统", "计算机网络", "数据库系统"];
export const EDUCATION_LINE = `主修课程：${COURSES.join("、")}。GPA 3.7/4.0，专业排名前 10%。`;
export const PDF_MARK = "云帆电商";
export const DOCX_MARK = "分布式限流组件";
export const OCR_WORDS = ["Coolto", "2026", "增长"];

export const WORK_LINES = [
  "负责订单中台的服务拆分与稳定性建设，将 1 个单体拆分为 6 个 Go 服务，梳理 48 个接口的依赖关系并制定灰度迁移顺序，核心接口 P99 从 820ms 降至 210ms，迁移期间未出现资损事故并保持对外接口完全兼容。",
  "搭建 Kafka 消息补偿机制，设计幂等键、死信队列与定时对账任务，覆盖下单、支付、退款 3 条链路，月均 1200 万笔订单的对账差错率由 0.8% 降至 0.05%，人工核对工作量每月减少约 60 小时。",
  "主导灰度发布与监控告警体系，统一接入链路追踪、日志与指标，按用户、地域和版本 3 个维度放量并支持一键回滚，线上故障平均恢复时间从 45 分钟缩短到 12 分钟，季度重大故障数由 5 次降至 1 次。",
  "设计库存预占与释放流程，使用 Redis Lua 脚本保证扣减原子性并以 MySQL 流水表兜底，配合超时回补任务处理异常订单，大促期间峰值 8 万 QPS 下保持零超卖，库存数据一致性校验通过率达到 99.99%。",
  "重构优惠计算引擎，将 27 条硬编码规则抽象为可配置的规则链，补充 320 个单元测试与回归用例，新活动上线周期从 5 天缩短到 1 天，运营团队可自行配置满减、折扣与会员价等常见活动类型。",
  "优化 MySQL 慢查询与索引设计，对 4 张亿级订单表完成分库分表与冷热归档，并编写自动化校验脚本保证迁移前后数据一致，列表查询平均耗时从 1.6 秒降至 180 毫秒，数据库主库负载下降 40%。",
  "建设接口自动化测试与持续集成流水线，把代码检查、单元测试、契约测试和镜像构建串联为统一流程，覆盖 6 个核心服务，发布频率由每两周 1 次提升到每天 3 次，回归测试人力投入减少 70%。",
  "牵头订单导出与报表异步化改造，引入任务队列、分片导出与断点续传能力，并为业务方提供进度查询与失败重试入口，单次导出上限由 5 万行提升到 200 万行，高峰期导出超时投诉下降 92%。",
  "指导 3 名新人熟悉领域模型与代码规范，编写 12 篇技术文档并组织每周代码评审，把常见故障的排查步骤沉淀为值班手册，新人独立承担需求的平均时间由 8 周缩短到 4 周，团队评审覆盖率达到 100%。",
  "推动订单状态机重构，将散落在 11 处的状态判断收敛为统一模型，明确 26 种合法流转并拦截非法跳转，为客服与财务提供可追溯的变更记录，因状态错乱产生的人工工单由每周 35 单下降到每周 2 单以内。",
  "负责支付渠道接入与路由策略，对接 5 家支付机构并统一签名、回调与退款接口，根据成功率与费率动态选择渠道，支付成功率由 96.2% 提升到 98.9%，新增渠道的平均开发周期由 3 周缩短到 4 天。",
  "开展容量评估与全链路压测，建立流量模型、影子库与压测数据隔离方案，连续 4 次大促前定位 17 个性能瓶颈并推动整改，大促期间核心链路可用性保持在 99.99%，服务器资源成本同比下降 23%。",
  "改造历史定时任务调度，把 60 余个单机脚本迁移到分布式调度平台并补齐重试、告警与执行审计，消除 8 处重复执行风险，夜间批处理总时长由 5 小时压缩到 1.5 小时，值班人员夜间告警减少 85%。",
];
export const PROJECT_LINES = [
  "使用 Go 与 Redis 实现分布式限流组件，支持令牌桶与滑动窗口 2 种算法，并通过本地预取减少网络往返，单机支持 5 万 QPS 且额外延迟低于 1 毫秒，被 9 个业务团队接入并用于活动、支付与登录等关键场景。",
  "编写压测工具与使用文档，提供 SDK、示例工程与接入检查清单，把参数选择方法整理成对照表，并录制 2 段演示说明常见误用，接入时间从 3 天缩短至 2 小时，使用者提出的重复问题数量每月减少约 80%。",
  "实现规则动态下发与热更新，基于 etcd 监听配置变更并增加本地快照兜底，当配置中心不可用时仍按最近一次有效规则运行，规则生效时间由分钟级缩短到 2 秒以内，演练中连续 6 次断网测试均未影响业务。",
  "为组件补充可观测能力，输出通过量、拒绝量与剩余配额等 14 项指标并提供看板模板，支持按业务方与接口维度下钻分析，帮助接入团队在 3 次流量突增中提前定位热点接口，避免了下游服务被击穿。",
  "建立单元测试、竞态检测与基准测试流程，核心模块测试覆盖率达到 91%，每次合并前自动比较性能基线并阻止超过 5% 的退化，发布 11 个版本期间保持接口向后兼容，未收到因升级引起的故障反馈。",
  "维护开源社区与版本路线，处理 73 个问题与 28 个合并请求，整理贡献指南与发布说明，并每月收集接入团队反馈排定优先级，累计发布 11 个稳定版本，外部贡献者由 1 人增加到 9 人，仓库获得 1200 个星标。",
  "扩展多语言接入能力，提供 Java 与 Python 客户端以及 HTTP 网关插件 3 种接入方式，抽取公共协议与一致性测试集，保证不同语言下的限流结果误差低于 1%，使非 Go 技术栈团队也能在半天内完成接入。",
  "优化热点键处理方案，使用键分片与本地计数合并降低单个 Redis 节点压力，并增加热点自动识别与报警，压测中热点场景的吞吐量提升 3.2 倍，P99 延迟由 9 毫秒降至 2.5 毫秒，集群负载分布更加均衡。",
];
export const JOB = [
  "【后端开发工程师】星河科技（虚构）", "工作地点：深圳", "岗位职责：",
  "1. 负责交易与订单系统的设计、开发与性能优化；", "2. 参与微服务架构演进，保障高并发场景下的稳定性；",
  "任职要求：", "1. 熟悉 Go 或 Java，了解微服务与消息队列（Kafka/RocketMQ）；", "2. 熟悉 MySQL、Redis；",
].join("\n");

/** Typed into the form by hand; the requirements are read out of the text. */
export const HAND_JOB = {
  title: "平台研发工程师", company: "青石网络（虚构）",
  text: "【平台研发工程师】青石网络（虚构）\n任职要求：\n1. 熟悉 Go 与分布式系统；\n2. 有限流或高并发经验。",
};
/** Pasted into a chat and left on its approval card, across a reload and a restart. */
export const WAITING_JOB = {
  title: "支付研发工程师", company: "南湾支付（虚构）",
  text: "【支付研发工程师】南湾支付（虚构）\n任职要求：\n1. 熟悉支付渠道与对账；\n2. 熟悉 MySQL。",
};
export const COMPANY = "星河科技（虚构）";

/** An interview invitation, as pasted from a mail program. Always for a day still to come. */
export function interviewMail(now = new Date()) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, 15, 0);
  const two = (value) => String(value).padStart(2, "0");
  const timeQuote = `${day.getFullYear()}年${day.getMonth() + 1}月${day.getDate()}日 15:00`;
  const date = [day.getFullYear(), two(day.getMonth() + 1), two(day.getDate())];
  return {
    startsAt: `${date.join("-")}T15:00`, stamp: `${date.join("")}T150000`, timeQuote,
    link: "https://meeting.example.com/j/73220", interviewer: "周老师",
    quotes: ["您的简历已通过筛选", "诚邀您参加第一轮视频面试"],
    text: [`主题：【${COMPANY}】后端开发工程师面试邀请`, "发件人：hr@xinghe.example.com", "",
      `${PERSON}，您好！`, "您的简历已通过筛选，诚邀您参加第一轮视频面试。", `时间：${timeQuote}，约 40 分钟`,
      "会议链接：https://meeting.example.com/j/73220", "面试官：周老师", `${COMPANY}人力资源部`].join("\n"),
  };
}

/** An application form on this computer, for the built-in browser. Counts what is really sent. */
export async function startFormSite() {
  const seen = { submitted: 0 };
  const server = createServer((request, response) => {
    if (request.method === "POST") seen.submitted += 1;
    response.writeHead(request.url === "/apply" ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    response.end(request.url === "/apply" ? FORM_PAGE : "");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    seen, url: `http://127.0.0.1:${server.address().port}/apply`,
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
  };
}

const FORM_PAGE = `<!doctype html><html lang="zh-CN"><head><title>投递申请表</title></head><body>
<h1>后端开发工程师 投递申请表</h1><form method="post" action="/submit">
<p><label for="name">姓名</label> <input id="name" name="name"></p>
<p><label for="phone">手机</label> <input id="phone" name="phone" type="tel"></p>
<p><label for="email">邮箱</label> <input id="email" name="email" type="email"></p>
<p><label for="about">自我评价</label> <textarea id="about" name="about"></textarea></p>
<p><button type="submit">提交申请</button></p></form></body></html>`;

/** Writes a PDF, a DOCX and a PNG into `directory` and returns their paths. */
export async function writeFixtures(directory) {
  const paths = {
    pdf: join(directory, "work-experience.pdf"),
    docx: join(directory, "project-experience.docx"),
    image: join(directory, "poster.png"),
  };
  await writeFile(paths.pdf, pdfWithSystemFont([
    `${PERSON} ${PHONE} ${EMAIL}`,
    `${PDF_MARK}（虚构） 后端开发工程师 2022-07 至今`, ...WORK_LINES,
    "海岭大学（虚构） 计算机科学与技术 本科 2018-09 至 2022-06", EDUCATION_LINE,
  ]));
  await writeFile(paths.docx, await docx([`${DOCX_MARK} 作者 2021-03 至 2021-12`, ...PROJECT_LINES]));
  await writeFile(paths.image, await poster());
  return paths;
}

/**
 * The font is named but not embedded, as Word and WPS often do. Reading its text needs the
 * character maps of pdf.js, which are data files that packaging can lose.
 */
function pdfWithSystemFont(lines) {
  const text = lines.map((line, index) => {
    const hex = Buffer.from(line, "utf16le").swap16().toString("hex");
    return `BT /F1 5 Tf 30 ${800 - index * 20} Td <${hex}> Tj ET`;
  }).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [6 0 R] >>",
    "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /DW 1000 /W [1 95 500] /FontDescriptor 7 0 R "
      + "/CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> >>",
    "<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [0 -120 1000 880] /ItalicAngle 0 "
      + "/Ascent 880 /Descent -120 /CapHeight 880 /StemV 93 >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    + offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")
    + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

async function docx(lines) {
  const JSZip = createRequire(require.resolve("mammoth"))("jszip");
  const zip = new JSZip();
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const office = "http://schemas.openxmlformats.org";
  zip.file("[Content_Types].xml", `${xml}<Types xmlns="${office}/package/2006/content-types">`
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", `${xml}<Relationships xmlns="${office}/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="${office}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/document.xml", `${xml}<w:document xmlns:w="${office}/wordprocessingml/2006/main"><w:body>`
    + lines.map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join("") + "</w:body></w:document>");
  return zip.generateAsync({ type: "nodebuffer" });
}

/** Drawn with the bundled résumé fonts, so it looks the same on every machine. */
async function poster() {
  const { createCanvas, GlobalFonts } = require("@napi-rs/canvas");
  const fonts = resolve(import.meta.dirname, "..", "..", "src/desktop/renderer/src/resume/template/fonts");
  for (const [file, name] of [["LiberationSerif-Regular.ttf", "PosterLatin"], ["NotoSerifSC-Regular.ttf", "PosterHan"]]) {
    if (!GlobalFonts.registerFromPath(join(fonts, file), name)) throw new Error(`Cannot load ${file} for the OCR picture`);
  }
  const canvas = createCanvas(1000, 420);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 1000, 420);
  context.fillStyle = "#111111";
  context.font = "64px PosterLatin, PosterHan";
  context.fillText("Coolto Growth Award 2026", 60, 130);
  context.fillText("用户增长专项二等奖", 60, 270);
  return canvas.toBuffer("image/png");
}
