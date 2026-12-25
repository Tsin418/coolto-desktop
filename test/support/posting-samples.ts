/**
 * Made-up chats, recruiter messages and copied job pages, with what must be read from each. Every
 * name is invented. `""` means the text does not say it, and nothing may be put there.
 */
export interface ExpectedJob {
  title: string;
  company: string;
  location: string;
  pay?: string;
  link?: string;
}
export interface PostingSample {
  name: string;
  text: string;
  jobs: ExpectedJob[];
}

const job = (title: string, company: string, location: string, pay = "", link = ""): ExpectedJob =>
  ({ title, company, location, pay, link });
const one = (name: string, text: string, expected: ExpectedJob): PostingSample => ({ name, text, jobs: [expected] });
const lines = (...all: string[]) => all.join("\n");

const DUTIES = ["岗位职责", "1. 负责核心系统的设计与开发；", "2. 参与性能优化。", "任职要求", "1. 本科及以上学历；", "2. 熟悉 Java 或 Go。"];
/** A page of a recruiting system, copied whole. */
const site = (before: string[], after: string[]) => lines("首页", "社会招聘", "校园招聘", "登录",
  ...before, ...DUTIES, "申请职位", ...after);
const HEAD = ["后端开发工程师", "北京 · 校招 · 全职"];

export const SAMPLES: PostingSample[] = [
  // Chats with several jobs.
  { name: "headhunter: three numbered jobs, the first with place before employer", text: lines(
    "猎头Amy 12:31", "兄弟这有三个机会，你看看", "",
    "1. 杭州 沧海支付 - 高级Go工程师 35-50K·15薪", "负责支付清结算系统，要求 5 年以上 Go 经验，熟悉 MySQL、Kafka。", "https://jobs.example.com/a1", "",
    "2. 深圳 飞鸟云 资深后端开发 40-55K", "岗位职责：负责对象存储网关。任职要求：熟悉分布式系统，有高并发经验。", "",
    "3. 【内推】微光科技 招 后端架构师，base上海，50-65K", "要求：8年以上经验，带过团队。有意发简历给我"),
    jobs: [job("高级Go工程师", "沧海支付", "杭州", "35-50K·15薪", "https://jobs.example.com/a1"),
      job("资深后端开发", "飞鸟云", "深圳", "40-55K"), job("后端架构师", "微光科技", "上海", "50-65K")] },
  { name: "circled numbers, one line each", text: lines("这几个在招，有兴趣回我",
    "①蓝鲸科技 产品经理 北京 25-40K", "②青橙网络 运营专员 上海 12-18K", "③云帆软件 测试工程师 广州 15-22K"),
    jobs: [job("产品经理", "蓝鲸科技", "北京", "25-40K"), job("运营专员", "青橙网络", "上海", "12-18K"), job("测试工程师", "云帆软件", "广州", "15-22K")] },
  { name: "Chinese numerals with labels below", text: lines("一、前端开发工程师", "公司：松果智能", "地点：成都", "薪资：18-25K",
    "链接：https://a.example.com/1", "二、数据分析师", "公司：海盐数据", "地点：南京", "薪资：15-20K", "链接：https://a.example.com/2"),
    jobs: [job("前端开发工程师", "松果智能", "成都", "18-25K", "https://a.example.com/1"), job("数据分析师", "海盐数据", "南京", "15-20K", "https://a.example.com/2")] },
  { name: "referral tags", text: lines("【内推】星河科技 招 算法工程师 base北京 30-60K", "链接 https://b.example.com/x",
    "【内推】山岚网络 招 客户端开发工程师 base深圳 25-45K", "链接 https://b.example.com/y"),
    jobs: [job("算法工程师", "星河科技", "北京", "30-60K", "https://b.example.com/x"), job("客户端开发工程师", "山岚网络", "深圳", "25-45K", "https://b.example.com/y")] },
  { name: "blank lines only", text: lines("杭州 沧海支付 高级Go工程师 35-50K", "https://jobs.example.com/a1", "",
    "深圳 飞鸟云 资深后端开发 40-55K", "https://jobs.example.com/a2"),
    jobs: [job("高级Go工程师", "沧海支付", "杭州", "35-50K", "https://jobs.example.com/a1"), job("资深后端开发", "飞鸟云", "深圳", "40-55K", "https://jobs.example.com/a2")] },
  { name: "line breaks only, with a bar", text: lines("微光科技｜后端架构师｜上海｜50-65K", "飞鸟云｜资深后端开发｜深圳｜40-55K"),
    jobs: [job("后端架构师", "微光科技", "上海", "50-65K"), job("资深后端开发", "飞鸟云", "深圳", "40-55K")] },
  { name: "English list from a recruiter", text: lines("Hi Sam, two roles for you:", "",
    "1) Senior Backend Engineer at Larkfield - London, UK - £70k-£90k", "https://c.example.com/1", "",
    "2) Data Engineer at Fieldmoss - Berlin, Germany - €65k-€80k", "https://c.example.com/2"),
    jobs: [job("Senior Backend Engineer", "Larkfield", "London, UK", "£70k-£90k", "https://c.example.com/1"),
      job("Data Engineer", "Fieldmoss", "Berlin, Germany", "€65k-€80k", "https://c.example.com/2")] },
  { name: "numbered jobs with numbered requirements inside", text: lines("1. 蓝鲸科技 产品经理 北京 25-40K", "要求：", "1）三年以上经验", "2）熟悉数据分析",
    "2. 青橙网络 运营专员 上海 12-18K", "要求：", "1）本科", "2）会写脚本"),
    jobs: [job("产品经理", "蓝鲸科技", "北京", "25-40K"), job("运营专员", "青橙网络", "上海", "12-18K")] },
  { name: "shared header carries the employer only", text: lines("公司名称：云杉仓配科技", "工作地点：深圳", "",
    "一、后端开发工程师", "任职要求：", "1、熟悉 Go", "", "二、测试工程师", "任职要求：", "1、熟悉接口测试"),
    jobs: [job("后端开发工程师", "云杉仓配科技", "深圳"), job("测试工程师", "云杉仓配科技", "深圳")] },
  { name: "codes per job", text: lines("JD1001 飞鸟云 资深后端开发 深圳 40-55K", "JD1002 飞鸟云 测试开发工程师 深圳 25-35K"),
    jobs: [job("资深后端开发", "飞鸟云", "深圳", "40-55K"), job("测试开发工程师", "飞鸟云", "深圳", "25-35K")] },
  // Short forms.
  one("city employer role pay", "深圳 飞鸟云 资深后端开发 40-55K", job("资深后端开发", "飞鸟云", "深圳", "40-55K")),
  one("referral 招 with base", "【内推】微光科技 招 后端架构师，base上海", job("后端架构师", "微光科技", "上海")),
  one("公司急招", "星河公司急招Java开发工程师，上海，20-30K", job("Java开发工程师", "星河公司", "上海", "20-30K")),
  one("two characters before 急招 could be anything", "松果急招 前端开发工程师 成都 18-25K", job("前端开发工程师", "", "成都", "18-25K")),
  one("招 glued", "飞鸟云招资深后端开发，坐标深圳，40-55K", job("资深后端开发", "飞鸟云", "深圳", "40-55K")),
  one("employer dash role", "沧海支付 - 高级Go工程师 杭州 35-50K·15薪", job("高级Go工程师", "沧海支付", "杭州", "35-50K·15薪")),
  one("role at employer, Chinese pay", "后端开发工程师 @ 晴川智能 杭州 2-3万", job("后端开发工程师", "晴川智能", "杭州", "2-3万")),
  one("chat header before", lines("王HR 昨天 21:15", "我们在找人：长风物流 招 后端开发工程师，广州，20-28K，感兴趣吗"), job("后端开发工程师", "长风物流", "广州", "20-28K")),
  one("a team word is no employer", "我们团队招产品经理，北京，欢迎推荐", job("产品经理", "", "北京")),
  one("a tech word is no employer", "深圳 云原生 开发工程师 40-55K", job("云原生 开发工程师", "", "深圳", "40-55K")),
  one("a field word is no employer", "上海 大数据 开发工程师 30-40K", job("大数据 开发工程师", "", "上海", "30-40K")),
  one("English hiring", "Northwind is hiring a Data Engineer in Singapore. DM me!", job("Data Engineer", "Northwind", "Singapore")),
  one("English at", "Backend Engineer at Larkfield | Remote | $120k-$150k", job("Backend Engineer", "Larkfield", "Remote", "$120k-$150k")),
  // Whole pages of recruiting systems.
  one("Beisen support line", site([...HEAD, "北辰科技 · 北森招聘提供技术支持"], ["© 北辰科技 版权所有"]), job("后端开发工程师", "北辰科技", "北京")),
  one("campus headline", site(["北辰科技校园招聘", ...HEAD], ["隐私政策"]), job("后端开发工程师", "北辰科技", "北京")),
  one("legal footer", site(HEAD, ["负责北辰科技核心业务系统", "© 北京北辰科技有限公司 版权所有"]), job("后端开发工程师", "北京北辰科技有限公司", "北京")),
  one("join us headline", site(["加入北辰科技", ...HEAD], ["隐私政策"]), job("后端开发工程师", "北辰科技", "北京")),
  one("page title above the job", site(["职位详情", ...HEAD, "北辰科技 · 北森招聘提供技术支持"], ["© 北辰科技 版权所有"]), job("后端开发工程师", "北辰科技", "北京")),
  one("Moka", site(["云舟网络社会招聘", "后端开发工程师", "上海 | 社招 | 全职"], ["云舟网络 | Powered by Moka", "© 2026 云舟网络"]), job("后端开发工程师", "云舟网络", "上海")),
  one("Moka, Chinese signature", site(["后端开发工程师", "上海 | 社招"], ["Moka 招聘提供技术支持"]), job("后端开发工程师", "", "上海")),
  one("Feishu", site(["远山数据招聘官网", "后端开发工程师", "深圳 · 全职"], ["远山数据 · 飞书招聘提供技术支持"]), job("后端开发工程师", "远山数据", "深圳")),
  one("Feishu signature only", site(["后端开发工程师", "深圳 · 全职"], ["由 飞书招聘 提供支持", "飞书招聘"]), job("后端开发工程师", "", "深圳")),
  one("Beisen alone", site(HEAD, ["北森招聘提供技术支持", "© 北森云计算有限公司 版权所有"]), job("后端开发工程师", "", "北京")),
  one("job board footer", site(HEAD, ["© 2026 猎聘 版权所有"]), job("后端开发工程师", "", "北京")),
  one("careers english", lines("Home", "Careers", "About us", "Sign in", "Join Larkfield", "Backend Engineer", "London, UK · Full-time",
    "Job description", "You will build the services behind our product.", "Requirements", "- Go", "- SQL", "Apply for this job", "© 2026 Larkfield Ltd. All rights reserved.", "Powered by Greenhouse"),
    job("Backend Engineer", "Larkfield", "London, UK")),
  one("Greenhouse alone", lines("Home", "Jobs", "Menu", "Backend Engineer", "Berlin, Germany", "Job description", "You will build services.",
    "Requirements", "- Go", "- SQL", "Apply for this job", "Powered by Greenhouse", "© 2026 Greenhouse Software, Inc."),
    job("Backend Engineer", "", "Berlin, Germany")),
  one("company careers title", lines("Fieldmoss Careers", "Open roles", "Sign in", "Data Engineer", "Utrecht, Netherlands",
    "About the role", "Fieldmoss builds sensors for farms.", "What you'll do", "- Build pipelines", "What we're looking for", "- SQL", "Apply now", "© 2026 Fieldmoss"),
    job("Data Engineer", "Fieldmoss", "Utrecht, Netherlands")),
  one("short page under a page title", lines("职位详情", "后端开发工程师", "北京 · 全职", "北辰科技", ...DUTIES),
    job("后端开发工程师", "北辰科技", "北京")),
  one("recruitment footer only, not said elsewhere", site(HEAD, ["© 北京天河人力资源服务有限公司 版权所有"]), job("后端开发工程师", "", "北京")),
  // Short texts that must stay as they are.
  one("description alone", lines("岗位职责", "1. 负责前端开发", "任职要求", "1. 熟悉 Vue"), job("", "", "")),
  one("agency client", "猎头：我的客户招后端开发工程师，上海，30-40K", job("后端开发工程师", "", "上海", "30-40K")),
  one("unnamed employer", "某知名互联网公司招产品经理 北京 30-45K", job("产品经理", "", "北京", "30-45K")),
  one("WeChat forward", lines("转发：", "【急招】蓝鲸科技 招 数据分析师 base杭州 15-20K", "邮箱 hr@lanjing.example.com"), job("数据分析师", "蓝鲸科技", "杭州", "15-20K")),
  { name: "two jobs, one unrecognised", text: lines("1. 飞鸟云 资深后端开发 深圳 40-55K https://d.example.com/1", "2. 还有个外企的活儿，做中台，45K https://d.example.com/2"),
    jobs: [job("资深后端开发", "飞鸟云", "深圳", "40-55K", "https://d.example.com/1"), job("还有个外企的活儿，做中台，45K", "", "", "", "https://d.example.com/2")] },
  { name: "markers with emoji", text: lines("📌微光科技 招 后端架构师 上海 50-65K", "📌飞鸟云 招 测试工程师 深圳 20-30K"),
    jobs: [job("后端架构师", "微光科技", "上海", "50-65K"), job("测试工程师", "飞鸟云", "深圳", "20-30K")] },
  { name: "职位一 / 职位二", text: lines("职位一：沧海支付 风控产品经理 杭州 25-35K", "职位二：沧海支付 清结算产品经理 杭州 28-38K"),
    jobs: [job("风控产品经理", "沧海支付", "杭州", "25-35K"), job("清结算产品经理", "沧海支付", "杭州", "28-38K")] },
  // What is not recognized stays apart: its pay and link must not reach another job.
  { name: "an unrecognised job between two, after a gap", text: lines("飞鸟云 资深后端开发 深圳 40-55K", "https://d.example.com/1", "",
    "还有个外企的活儿做中台 45-60K", "https://d.example.com/2", "", "微光科技 后端架构师 上海 50-65K", "https://d.example.com/3"),
    jobs: [job("资深后端开发", "飞鸟云", "深圳", "40-55K", "https://d.example.com/1"), job("还有个外企的活儿做中台", "", "", "45-60K", "https://d.example.com/2"),
      job("后端架构师", "微光科技", "上海", "50-65K", "https://d.example.com/3")] },
  { name: "an unrecognised job above the first name", text: lines("兄弟有两个机会", "", "有个做中台的外企，45-60K，https://d.example.com/9", "",
    "微光科技 后端架构师 上海 50-65K", "https://d.example.com/3"),
    jobs: [job("有个做中台的外企", "", "", "45-60K", "https://d.example.com/9"), job("后端架构师", "微光科技", "上海", "50-65K", "https://d.example.com/3")] },
  { name: "figures in numbered duties are not another job", text: lines("后端开发工程师 北京 20-30K", "岗位职责：", "1. 支撑 20w 并发和 10k QPS",
    "2. 配合测试工程师", "3、对接产品经理", "任职要求：", "1. 本科"),
    jobs: [job("后端开发工程师", "", "北京", "20-30K")] },
  one("duties with their own numbers and gaps", lines("蓝鲸科技 后端开发工程师 北京 20-30K", "", "岗位职责：", "", "1. 指导初级工程师", "", "2. 支撑 20k 用户"),
    job("后端开发工程师", "蓝鲸科技", "北京", "20-30K")),
];
