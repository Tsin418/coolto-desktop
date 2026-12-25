/**
 * Made-up texts written by a reviewer who had not seen the rules, in five rounds and in the window. What each must
 * give: name, company, city, pay and link of every job. "" where the text does not say it for sure;
 * nothing that belongs to another job, and no district or trade in the place of the company.
 */
type Job = [title: string, company: string, location: string, pay: string, link: string];
export interface ReviewSample { name: string; text: string; jobs: Job[] }

const ROUND_ONE: ReviewSample[] = [
  // ---------- several jobs in a chat
  { name: "m01 numbered with 、", text: `在吗～手里有几个急的
1、上海 蓝鲸云 高级前端工程师 30-45K
2、北京 橙子出行 iOS开发 28-40K·14薪 https://jobs.example.com/ios
3、远程 拾光笔记 全栈工程师 20-35K
感兴趣回我哈`, jobs: [["高级前端工程师","蓝鲸云","上海","30-45K",""],["iOS开发","橙子出行","北京","28-40K·14薪","https://jobs.example.com/ios"],["全栈工程师","","远程","20-35K",""]] },
  { name: "m02 circled", text: `①【星河汽车】嵌入式软件工程师｜合肥｜25-40K
②【星河汽车】测试工程师｜上海｜18-30K
③【星河汽车】产品经理｜合肥｜20-35K`, jobs: [["嵌入式软件工程师","星河汽车","合肥","25-40K",""],["测试工程师","星河汽车","上海","18-30K",""],["产品经理","星河汽车","合肥","20-35K",""]] },
  { name: "m03 chinese numerals with fields", text: `一、数据分析师
公司：青禾科技有限公司
地点：杭州
薪资：18-28K
链接：https://a.example.com/1

二、数据工程师
公司：青禾科技有限公司
地点：南京
薪资：25-40K
链接：https://a.example.com/2`, jobs: [["数据分析师","青禾科技有限公司","杭州","18-28K","https://a.example.com/1"],["数据工程师","青禾科技有限公司","南京","25-40K","https://a.example.com/2"]] },
  { name: "m04 shared company header", text: `我们公司是量子跃迁（北京）科技有限公司，目前在招：
1. 算法工程师（NLP方向） 40-70K
2. 后端开发工程师 30-50K
3. HRBP 25-35K
工作地点：北京海淀
简历投递：hr@example.com`, jobs: [["算法工程师（NLP方向）","量子跃迁（北京）科技有限公司","","40-70K",""],["后端开发工程师","量子跃迁（北京）科技有限公司","","30-50K",""],["HRBP","量子跃迁（北京）科技有限公司","北京海淀","25-35K",""]] },
  { name: "m05 blank separated referrals", text: `【内推】小鹿电商 招 运营专员 坐标广州 8-12K

【内推】海豚音乐 招 音频算法工程师 坐标深圳 35-60K

【内推】极光游戏 招 Unity开发 坐标成都 20-35K`, jobs: [["运营专员","小鹿电商","广州","8-12K",""],["音频算法工程师","海豚音乐","深圳","35-60K",""],["Unity开发","极光游戏","成都","20-35K",""]] },
  { name: "m06 english list", text: `Hi! A few roles you might like:

1. Senior Backend Engineer - Northwind Labs - Berlin - €80k-€100k
https://boards.greenhouse.io/northwind/jobs/111

2. Staff Data Engineer - Contoso Health - London - £90k-£120k
https://boards.greenhouse.io/contoso/jobs/222`, jobs: [["Senior Backend Engineer","Northwind Labs","Berlin","€80k-€100k","https://boards.greenhouse.io/northwind/jobs/111"],["Staff Data Engineer","Contoso Health","London","£90k-£120k","https://boards.greenhouse.io/contoso/jobs/222"]] },
  { name: "m07 responsibilities numbered: ONE job", text: `高级产品经理
公司：云杉网络
地点：北京
岗位职责：
1. 负责B端产品规划，协同后端开发工程师推进落地；
2. 与数据分析师合作，搭建指标体系；
3. 带领2-3人产品团队。
任职要求：
1. 5年以上产品经理经验；
2. 熟悉SaaS业务；
3. 有测试工程师或前端工程师背景优先。`, jobs: [["高级产品经理","云杉网络","北京","",""]] },
  { name: "m08 wrapped lines per job no numbers", text: `飞梭物流 | 供应链产品经理 | 上海
25-40K·15薪
https://x.example.com/job/1
飞梭物流 | 仓储算法专家 | 杭州
50-80K·16薪
https://x.example.com/job/2`, jobs: [["供应链产品经理","飞梭物流","上海","25-40K·15薪","https://x.example.com/job/1"],["仓储算法专家","飞梭物流","杭州","50-80K·16薪","https://x.example.com/job/2"]] },
  { name: "m09 link before the next number", text: `1.墨水屏科技 固件工程师 深圳 20-30K
投递：https://m.example.com/a
2.小满金服 风控策略 上海 30-45K
投递：https://m.example.com/b
3.春风医疗 注册专员 苏州 10-15K
投递：https://m.example.com/c`, jobs: [["固件工程师","墨水屏科技","深圳","20-30K","https://m.example.com/a"],["风控策略","小满金服","上海","30-45K","https://m.example.com/b"],["注册专员","春风医疗","苏州","10-15K","https://m.example.com/c"]] },
  { name: "m10 one with no pay between", text: `1. 杭州 沧浪网络 高级Java工程师 30-50K
2. 有个CTO机会，公司保密，细节电话聊
3. 上海 沧浪网络 运维工程师 20-30K`, jobs: [["高级Java工程师","沧浪网络","杭州","30-50K",""],["有个CTO机会，公司保密，细节电话聊","","","",""],["运维工程师","沧浪网络","上海","20-30K",""]] },
  { name: "m11 header is a job itself with own salary", text: `急招！北极星教育 课程顾问 武汉 10-20K 底薪+提成
另外还有：
· 教研老师 武汉 8-15K
· 直播运营 长沙 9-14K`, jobs: [["课程顾问","北极星教育","武汉","10-20K",""],["教研老师","","武汉","8-15K",""],["直播运营","","长沙","9-14K",""]] },
  { name: "m12 WeChat exported with names/time", text: `猎头Amy 10:21
老师您好，看下这两个
猎头Amy 10:22
【岗位】CV算法工程师【公司】灵犀视觉【地点】北京【薪资】45-70K*15
猎头Amy 10:23
【岗位】自动驾驶规控工程师【公司】行者智驾【地点】苏州【薪资】40-65K*14`, jobs: [["CV算法工程师","灵犀视觉","北京","45-70K",""],["自动驾驶规控工程师","行者智驾","苏州","40-65K",""]] },
  { name: "m13 emoji bullets", text: `🔥 银杏资本｜投资经理｜北京｜30-50K
🔥 银杏资本｜行业研究员｜上海｜20-35K
投递邮箱 cv@example.com`, jobs: [["投资经理","银杏资本","北京","30-50K",""],["行业研究员","银杏资本","上海","20-35K",""]] },
  { name: "m14 one title + 3 cities in table-ish", text: `岗位一：前端开发工程师（杭州）
薪资：25-40K
岗位二：Java开发工程师（成都）
薪资：20-35K
公司：蜂鸟即配`, jobs: [["前端开发工程师","","杭州","25-40K",""],["Java开发工程师","蜂鸟即配","成都","20-35K",""]] },
  { name: "m15 en inline 'is hiring'", text: `Two openings:
- Acme Robotics is hiring a Firmware Engineer in Boston, $130k-$160k https://acme.example.com/fw
- Umbrella Bio is hiring a Clinical Data Manager in Basel, CHF 110k-130k https://umbrella.example.com/cdm`, jobs: [["Firmware Engineer","Acme Robotics","Boston","$130k-$160k","https://acme.example.com/fw"],["Clinical Data Manager","Umbrella Bio","Basel","110k-130k","https://umbrella.example.com/cdm"]] },
  { name: "m16 second job has no city; must not inherit", text: `深圳 大疆湾科技 结构工程师 25-40K

飞屿科技 招 UI设计师，15-25K`, jobs: [["结构工程师","大疆湾科技","深圳","25-40K",""],["UI设计师","飞屿科技","","15-25K",""]] },
  { name: "m17 link only on 2nd", text: `1）腾云智算 C++开发工程师 北京/上海 30-60K
2）腾云智算 SRE工程师 北京 30-55K 详情 https://t.example.com/sre`, jobs: [["C++开发工程师","腾云智算","北京/上海","30-60K",""],["SRE工程师","腾云智算","北京","30-55K","https://t.example.com/sre"]] },
  // ---------- single short lines
  { name: "s01", text: `云帆智能急招嵌入式工程师，坐标西安，18-30K，双休`, jobs: [["嵌入式工程师","云帆智能","西安","18-30K",""]] },
  { name: "s02", text: `朋友公司招前端，base北京，25-40k，有兴趣吗`, jobs: [["前端","","北京","25-40k",""]] },
  { name: "s03", text: `【急招】南京 白鹭软件 测试开发工程师 20-32K·13薪`, jobs: [["测试开发工程师","白鹭软件","南京","20-32K·13薪",""]] },
  { name: "s04", text: `你好，我们这边是做跨境电商的，想找一位海外运营经理，工作地点在厦门，薪资15-25K`, jobs: [["海外运营经理","","厦门","15-25K",""]] },
  { name: "s05", text: `字节跳动-抖音-后端开发工程师-北京-社招`, jobs: [["后端开发工程师","字节跳动","北京","",""]] },
  { name: "s06", text: `Product Lead at Fernway Health, Manchester (hybrid), £75,000 - £90,000`, jobs: [["Product Lead","Fernway Health","Manchester","£75,000 - £90,000",""]] },
  { name: "s07", text: `We're hiring! Senior Designer @ Lumen Studio — Remote (EU) — €65k-€80k`, jobs: [["Senior Designer","Lumen Studio","Remote","€65k-€80k",""]] },
  { name: "s08", text: `小红书内推：商业化产品经理，上海，30-60K·15薪，内推码ABC123，https://job.example.com/r/ABC123`, jobs: [["商业化产品经理","小红书","上海","30-60K·15薪","https://job.example.com/r/ABC123"]] },
  { name: "s09", text: `美的集团 2027校招 嵌入式软件工程师 佛山 年薪20-28万`, jobs: [["嵌入式软件工程师","美的集团","佛山","20-28万",""]] },
  { name: "s10", text: `招聘：行政前台，北京朝阳区望京，6-8K，五险一金，联系王小姐`, jobs: [["行政前台","","北京朝阳区望京","6-8K",""]] },
  { name: "s11", text: `帮转：安徽中科智驰科技有限公司诚聘电气工程师2名，合肥高新区，月薪1.2-1.8万`, jobs: [["电气工程师","安徽中科智驰科技有限公司","合肥高新区","1.2-1.8万",""]] },
  { name: "s12", text: `这个岗位怎么样：杭州 | 某头部电商 | 资深推荐算法 | 60-90K`, jobs: [["资深推荐算法","","杭州","60-90K",""]] },
  { name: "s13 not in city: 北京银行", text: `北京银行 上海分行 客户经理 10-18K`, jobs: [["客户经理","北京银行","上海","10-18K",""]] },
  { name: "s14 company with city name", text: `上海电气 招 电气工程师 base无锡 12-20K`, jobs: [["电气工程师","上海电气","无锡","12-20K",""]] },
  { name: "s15", text: `Backend Engineer (Go) | PayNest | Singapore | SGD 7,000 - 10,000 | https://paynest.example.com/jobs/9`, jobs: [["Backend Engineer (Go)","PayNest","Singapore","","https://paynest.example.com/jobs/9"]] },
  { name: "s16 traditional", text: `【職缺】台北 晨星數位 前端工程師 月薪60K-90K`, jobs: [["前端工程師","晨星數位","台北","60K-90K",""]] },
  { name: "s17 greeting then line", text: `王先生您好，看到您的简历很匹配。我司（鲸落科技）正在招聘Go开发工程师，工作地点深圳南山，薪资35-55K·14薪，方便聊聊吗？`, jobs: [["Go开发工程师","鲸落科技","深圳南山","35-55K·14薪",""]] },
  { name: "s18 experience not city", text: `大连 星海软件 对日BSE 日语N1 5年以上 15-22K`, jobs: [["对日BSE","星海软件","大连","15-22K",""]] },
  // ---------- whole pages
  { name: "p01 beisen", text: `首页
社会招聘
校园招聘
登录
Java开发工程师
全职 | 研发类 | 武汉市 | 招聘人数：3人 | 发布于 2026-12-01
申请职位
分享
收藏
工作职责
负责长江智造核心业务系统的设计与开发；
参与系统架构优化。
任职资格
本科及以上学历，3年以上Java经验；
熟悉Spring Boot、MySQL。
相似职位
前端开发工程师
测试工程师
长江智造 · 北森招聘提供技术支持
隐私政策`, jobs: [["Java开发工程师","长江智造","武汉市","",""]] },
  { name: "p02 moka", text: `青藤制药校园招聘
首页 职位 我的投递
登录/注册
职位详情
药物研发工程师
苏州 | 研发 | 校招 | 2026-11-20 发布
投递简历
职位描述
岗位职责
1、负责小分子药物的合成与工艺开发；
2、撰写实验记录与报告。
任职要求
1、药学、化学相关专业硕士及以上；
2、有实验室经验。
© 2026 青藤制药 由 Moka 提供技术支持`, jobs: [["药物研发工程师","青藤制药","苏州","",""]] },
  { name: "p03 feishu", text: `加入海棠智能
职位
关于我们
登录
大模型应用工程师
北京
正式
技术
职位 ID：A12345
投递
职位描述
1、负责大模型应用的落地；
2、优化提示词与检索链路。
职位要求
1、计算机相关专业；
2、熟悉Python。
飞书招聘 技术支持`, jobs: [["大模型应用工程师","海棠智能","北京","",""]] },
  { name: "p04 greenhouse", text: `Back to jobs
Senior Product Designer
Toronto, ON
Apply
About Brightwheel Kitchens
Brightwheel Kitchens builds software for restaurants.
What you'll do
Lead design for our ordering product.
Work with engineers and researchers.
What we're looking for
5+ years of product design experience.
The base salary range is $120,000 - $150,000 CAD.
Create a Job Alert
Powered by Greenhouse
Read our Privacy Policy`, jobs: [["Senior Product Designer","Brightwheel Kitchens","Toronto, ON","$120,000 - $150,000",""]] },
  { name: "p05 lever", text: `Halcyon Maps
Machine Learning Engineer
Amsterdam / Engineering – Perception / Full-time / Hybrid
Apply for this job
We are building maps for autonomous delivery.
Responsibilities
Train and ship perception models.
Requirements
3+ years with PyTorch.
Apply for this job
Halcyon Maps Home Page
Jobs powered by Lever`, jobs: [["Machine Learning Engineer","Halcyon Maps","Amsterdam","",""]] },
  { name: "p06 workday", text: `Skip to main content
Careers at Ostrich Bank
Search for Jobs
Risk Analyst
Apply
locations
Dublin
time type
Full time
posted on
Posted 3 Days Ago
job requisition id
R-004512
Job Description
Monitor credit risk across the portfolio.
Qualifications
Degree in finance or statistics.
2+ years in risk.
© 2026 Workday, Inc. All rights reserved.`, jobs: [["Risk Analyst","Ostrich Bank","Dublin","",""]] },
  { name: "p07 boss", text: `BOSS直聘
首页 职位 公司 校园
招聘中
Android开发工程师
20-35K·14薪
广州 3-5年 本科
感兴趣
立即沟通
职位描述
Android Kotlin
1. 负责App客户端开发；
2. 优化性能。
任职要求：
1. 3年以上Android开发经验；
李女士 刚刚活跃
橘子互娱 · 招聘专员
公司基本信息
橘子互娱
A轮
100-499人
互联网
工作地址
广州天河区珠江新城
BOSS 安全提示
©2026 北京华品博睿网络技术有限公司 版权所有`, jobs: [["Android开发工程师","橘子互娱","广州","20-35K·14薪",""]] },
  { name: "p08 liepin", text: `猎聘
我的猎聘
财务经理
25-35k·13薪
上海-浦东新区 5-10年 本科
投简历
聊一聊
职位介绍
职位描述：
负责公司财务核算与报表；
统筹预算管理。
任职要求：
CPA优先；
5年以上工作经验。
企业介绍
瑞禾食品（上海）有限公司
食品/饮料 | 500-999人
猎聘温馨提示
同道精英（天津）信息技术有限公司 版权所有`, jobs: [["财务经理","瑞禾食品（上海）有限公司","上海-浦东新区","25-35k·13薪",""]] },
  { name: "p09 footer only full name", text: `招聘首页
职位列表
算法工程师
成都市
校招
立即投递
岗位职责
参与搜索与推荐算法研发；
负责特征工程。
岗位要求
2027届硕士及以上；
熟悉机器学习常用算法。
Copyright © 2020-2026 成都锦书网络科技有限公司 版权所有 蜀ICP备2020000000号`, jobs: [["算法工程师","","成都市","",""]] },
  { name: "p10 field title above", text: `职位详情
供应链计划专员
青岛
全职
薪资面议
工作内容
负责需求预测与库存计划；
跟进供应商交付。
任职要求
本科及以上学历；
熟练使用Excel。
公司介绍
海沃尔电器是一家专注小家电的公司。`, jobs: [["供应链计划专员","","青岛","面议",""]] },
  { name: "p11 linkedin", text: `Skip to main content
Data Scientist
Mapleleaf Insurance · Vancouver, BC, Canada · 2 weeks ago · Over 100 applicants
Hybrid Full-time
Easy Apply
Save
About the job
Build pricing models and work with actuaries.
Requirements
Python and SQL.
Set alert for similar jobs
Data Scientist, Vancouver
LinkedIn Corporation © 2026`, jobs: [["Data Scientist","Mapleleaf Insurance","Vancouver, BC, Canada","",""]] },
  { name: "p12 ashby", text: `Quillpen
Founding Engineer
Location
New York City
Employment Type
Full time
Department
Engineering
Compensation
$160K – $200K • Offers Equity
Overview
Application
We make writing tools for lawyers.
What you'll do
Ship features end to end.
Requirements
Strong TypeScript.
Powered by Ashby
Privacy Policy`, jobs: [["Founding Engineer","","New York City","$160K – $200K",""]] },
  { name: "p13 noise: other jobs on page with companies", text: `首页
职位搜索
UI设计师
9-14K
郑州-金水区
申请职位
岗位职责
负责App界面设计；
输出设计规范。
任职要求
2年以上经验；
熟练使用Figma。
看过该职位的人还看了
平面设计师 灰狼传媒 5-8K 郑州
视觉设计师 白桦科技 8-12K 郑州
智联招聘 © 智联招聘 版权所有`, jobs: [["UI设计师","","郑州-金水区","9-14K",""]] },
  { name: "p14 join slogan not a company", text: `加入我们
和优秀的人一起工作
后端开发工程师
深圳
立即申请
职位描述
负责支付系统研发；
参与技术方案评审。
任职要求
熟悉Go或Java；
有高并发经验。
© 2026 版权所有`, jobs: [["后端开发工程师","","深圳","",""]] },
  { name: "p15 vendor powered with english", text: `Pebble & Pine Careers
Open positions
Store Manager
Leeds
Apply now
The role
Run our Leeds shop and lead a team of eight.
Requirements
Retail management experience.
Powered by Teamtailor`, jobs: [["Store Manager","Pebble & Pine","Leeds","",""]] },
  { name: "p16 beisen full co", text: `江南重工招聘官网
社会招聘 > 职位详情
焊接工艺工程师
工作地点：无锡
发布时间：2026-12-10
申请职位
职位描述
编制焊接工艺规程；
解决现场工艺问题。
任职资格
材料、焊接相关专业；
持有IWE证书优先。
© 江南重工集团股份有限公司 技术支持：北森云计算`, jobs: [["焊接工艺工程师","江南重工","无锡","",""]] },
  { name: "p17 other company in body as competitor", text: `职位详情
商务拓展经理
北京
申请
岗位职责
拓展与腾讯、阿里巴巴等客户的合作；
负责合同谈判。
任职要求
有字节跳动、美团工作经验优先；
3年以上BD经验。`, jobs: [["商务拓展经理","","北京","",""]] },
  { name: "p18 careers at vs product", text: `Jobs
Life at Tidewater
Marketing Associate
Lisbon, Portugal
Full-time
Apply for this job
About Tidewater
Tidewater is a travel company.
Responsibilities
Run paid campaigns.
Qualifications
Fluent English.
© 2026 SmartRecruiters Inc.`, jobs: [["Marketing Associate","Tidewater","Lisbon, Portugal","",""]] },
  // ---------- not jobs / dangerous
  { name: "n01 interview notice", text: `您好，青云科技邀请您参加后端开发工程师一面，时间：12月28日 14:30，腾讯会议 123-456-789`, jobs: [["","","","",""]] },
  { name: "n02 one job two paragraphs", text: `微光科技 后端架构师 上海 50-65K

岗位亮点：
技术团队50人，直接向CTO汇报，前端工程师和产品经理都在上海。

投递：https://w.example.com/1`, jobs: [["后端架构师","微光科技","上海","50-65K","https://w.example.com/1"]] },
  { name: "n03 one job, bullets with pay parts", text: `橡树智能招聘销售总监
base深圳
薪资构成：
1. 底薪30-50K
2. 提成另算
3. 期权
要求：10年以上经验`, jobs: [["销售总监","橡树智能","深圳","",""]] },
  { name: "n04 job with two locations with separate pay", text: `数据平台工程师（北京/上海）
北京：30-50K
上海：28-48K
公司：层云数据`, jobs: [["数据平台工程师","层云数据","北京/上海","30-50K",""]] },
  { name: "n05 one job process steps", text: `【校招】海星银行 管培生 天津 
流程：1.网申 2.测评 3.面试 4.体检
截止1月15日
https://h.example.com/campus`, jobs: [["管培生","海星银行","天津","","https://h.example.com/campus"]] },
];

const ROUND_TWO: ReviewSample[] = [
  // ---- a word that is not an employer
  ...([
 ["深圳 南山 后端开发工程师 30-50K", ["后端开发工程师","","深圳","30-50K",""]],
 ["北京 望京 iOS开发工程师 30-45K", ["iOS开发工程师","","北京","30-45K",""]],
 ["上海 张江 芯片验证工程师 40-60K", ["芯片验证工程师","","上海","40-60K",""]],
 ["杭州 滨江 前端开发工程师 20-35K·14薪", ["前端开发工程师","","杭州","20-35K·14薪",""]],
 ["广州 跨境电商 运营专员 8-12K", ["运营专员","","广州","8-12K",""]],
 ["上海 新能源 电控工程师 25-40K", ["电控工程师","","上海","25-40K",""]],
 ["深圳 半导体 工艺工程师 20-30K", ["工艺工程师","","深圳","20-30K",""]],
 ["北京 外包 Java开发工程师 15-25K", ["Java开发工程师","","北京","15-25K",""]],
 ["深圳 React 前端开发工程师 25-40K", ["前端开发工程师","","深圳","25-40K",""]],
 ["上海 上市公司 财务主管 20-30K", ["财务主管","","上海","20-30K",""]],
 ["成都 创业公司 产品经理 15-25K", ["产品经理","","成都","15-25K",""]],
 ["武汉 光谷 测试开发工程师 15-22K", ["测试开发工程师","","武汉","15-22K",""]],
 ["苏州 自动驾驶 感知算法工程师 40-60K", ["感知算法工程师","","苏州","40-60K",""]],
 ["北京 不加班 产品运营专员 10-15K", ["产品运营专员","","北京","10-15K",""]],
 ["大家好 招 前端开发工程师 base 上海 20-30K", ["前端开发工程师","","上海","20-30K",""]],
 ["长期招 兼职翻译 远程", ["兼职翻译","","远程","",""]],
 ["组里招算法实习生，base北京，400/天", ["算法实习生","","北京","",""]],
 ["老东家招后端开发工程师，杭州，30-45K", ["后端开发工程师","","杭州","30-45K",""]],
 ["上海地区招销售代表 8-15K", ["销售代表","","上海","8-15K",""]],
 ["实验室招科研助理 南京 6-9K", ["科研助理","","南京","6-9K",""]],
 ["有没有做过 Java开发工程师 的朋友 杭州 20-35K", ["Java开发工程师","","杭州","20-35K",""]],
 ["西安 独角兽 嵌入式开发工程师 20-35K", ["嵌入式开发工程师","","西安","20-35K",""]],
 ["北京 美团 后端开发工程师 30-50K", ["后端开发工程师","美团","北京","30-50K",""]],
 ["深圳 大模型 应用开发工程师 35-60K", ["应用开发工程师","","深圳","35-60K",""]],
 ["上海 静安寺 行政主管 12-18K", ["行政主管","","上海","12-18K",""]],
 ["郑州 五险一金 会计 5-8K", ["会计","","郑州","5-8K",""]],
 ["深圳 年后入职 硬件工程师 20-35K", ["硬件工程师","","深圳","20-35K",""]],
 ["杭州 直播带货 主播 10-30K", ["主播","","杭州","10-30K",""]],
 ["上海 日企 对日运维工程师 15-22K", ["对日运维工程师","","上海","15-22K",""]],
 ["厦门 软件园 Android开发工程师 15-25K", ["Android开发工程师","","厦门","15-25K",""]],
 ["深圳 科技园 嵌入式软件工程师 20-35K", ["嵌入式软件工程师","","深圳","20-35K",""]],
 ["北京 中关村软件园 算法工程师 40-60K", ["算法工程师","","北京","40-60K",""]],
 ["广州 生物医药 注册专员 10-15K", ["注册专员","","广州","10-15K",""]],
 ["Hi Tom, Senior Data Engineer | Remote | $150k-$180k", ["Senior Data Engineer","","Remote","$150k-$180k",""]],
  ] as Array<[string, Job]>).map(([text, job], at) => ({ name: `w${at + 1} ${text}`, text, jobs: [job] })),
  // ---- swaps between jobs
  { name: "x01 link above its job", text: `https://a.example.com/1
杭州 沧海支付 高级Go工程师 35-50K

https://a.example.com/2
深圳 飞鸟云 资深后端开发 40-55K`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K","https://a.example.com/1"],["资深后端开发","飞鸟云","深圳","40-55K","https://a.example.com/2"]] },
  { name: "x02 labelled blocks, company first", text: `公司：甲辰科技
岗位：后端开发工程师
地点：深圳
薪资：30-40K

公司：乙巳网络
岗位：前端开发工程师
地点：杭州
薪资：25-35K`, jobs: [["后端开发工程师","甲辰科技","深圳","30-40K",""],["前端开发工程师","乙巳网络","杭州","25-35K",""]] },
  { name: "x03 labelled blocks, second one names no company", text: `公司：甲辰科技
岗位：后端开发工程师
薪资：30-40K

岗位：前端开发工程师
薪资：25-35K
地点：杭州`, jobs: [["后端开发工程师","甲辰科技","","30-40K",""],["前端开发工程师","","杭州","25-35K",""]] },
  { name: "x04 stacked cards", text: `后端开发工程师
飞鸟云科技 | 深圳
30-45K

前端开发工程师
沧海网络 | 杭州
25-40K`, jobs: [["后端开发工程师","飞鸟云科技","深圳","30-45K",""],["前端开发工程师","沧海网络","杭州","25-40K",""]] },
  { name: "x05 stacked without blank lines", text: `产品经理
晨光文具
上海
20-30K
数据分析师
百川银行
北京
25-35K`, jobs: [["产品经理","","上海","20-30K",""],["数据分析师","百川银行","北京","25-35K",""]] },
  { name: "x06 city above job", text: `【上海】
1. 云梯科技 后端开发工程师 30-50K
2. 云梯科技 前端开发工程师 25-40K
【深圳】
3. 云梯科技 测试工程师 20-30K`, jobs: [["后端开发工程师","云梯科技","上海","30-50K",""],["前端开发工程师","云梯科技","上海","25-40K",""],["测试工程师","云梯科技","深圳","20-30K",""]] },
  { name: "x07 link lines below each, number on own line", text: `1
沧海支付 高级Go工程师 杭州 35-50K
https://a.example.com/1
2
飞鸟云 资深后端开发 深圳 40-55K
https://a.example.com/2`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K","https://a.example.com/1"],["资深后端开发","飞鸟云","深圳","40-55K","https://a.example.com/2"]] },
  { name: "x08 unknown job name between two known", text: `1. 沧海支付 高级Go工程师 杭州 35-50K https://a.example.com/1
2. 飞鸟云 增长黑客 深圳 40-55K https://a.example.com/2
3. 微光科技 后端架构师 上海 50-65K https://a.example.com/3`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K","https://a.example.com/1"],["增长黑客","飞鸟云","深圳","40-55K","https://a.example.com/2"],["后端架构师","微光科技","上海","50-65K","https://a.example.com/3"]] },
  { name: "x09 unknown name, no pay, own city: must not lend the city", text: `1. 沧海支付 高级Go工程师 35-50K
2. 飞鸟云 增长黑客 深圳
3. 微光科技 后端架构师 50-65K`, jobs: [["高级Go工程师","沧海支付","","35-50K",""],["增长黑客","","深圳","",""],["后端架构师","微光科技","","50-65K",""]] },
  { name: "x10 pay below only for second", text: `沧海支付 高级Go工程师 杭州
飞鸟云 资深后端开发 深圳
薪资 40-55K`, jobs: [["高级Go工程师","沧海支付","杭州","",""],["资深后端开发","飞鸟云","深圳","40-55K",""]] },
  { name: "x11 two companies' forwarded JD with sections", text: `【沧海支付】高级Go工程师（杭州）
薪资：35-50K
职责：
1. 负责支付核心链路
要求：
1. 5年以上Go经验
https://a.example.com/1

【飞鸟云】资深后端开发（深圳）
薪资：40-55K
职责：
1. 负责云平台控制面
要求：
1. 熟悉K8s
https://a.example.com/2`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K","https://a.example.com/1"],["资深后端开发","飞鸟云","深圳","40-55K","https://a.example.com/2"]] },
  { name: "x12 english, link above", text: `https://jobs.example.com/a
Senior Backend Engineer at Acme Robotics, Boston, $150k-$180k

https://jobs.example.com/b
Data Analyst at Umbrella Health, Chicago, $90k-$110k`, jobs: [["Senior Backend Engineer","Acme Robotics","Boston","$150k-$180k","https://jobs.example.com/a"],["Data Analyst","Umbrella Health","Chicago","$90k-$110k","https://jobs.example.com/b"]] },
  { name: "x13 yearly pay", text: `1. 沧海支付 风控总监 杭州 年薪80-120万
2. 沧海支付 合规经理 杭州 年薪40-60万`, jobs: [["风控总监","沧海支付","杭州","80-120万",""],["合规经理","沧海支付","杭州","40-60万",""]] },
  { name: "x14 pay as a single number", text: `1. 沧海支付 高级Go工程师 杭州 45K
2. 飞鸟云 资深后端开发 深圳 50K以上`, jobs: [["高级Go工程师","沧海支付","杭州","45K",""],["资深后端开发","飞鸟云","深圳","50K以上",""]] },
  { name: "x15 a referral group digest with code", text: `【飞鸟云春招内推】
内推码：FN2027
1. 后端开发工程师 深圳
2. 前端开发工程师 深圳
3. 产品经理 北京
投递链接：https://f.example.com/campus`, jobs: [["后端开发工程师","","深圳","","https://f.example.com/campus"],["前端开发工程师","","深圳","","https://f.example.com/campus"],["产品经理","","北京","","https://f.example.com/campus"]] },
  // ---- one job that must stay one
  { name: "y01 levels", text: `Java开发工程师
薪资：初级 12-18K，中级 18-25K，高级 25-35K
地点：武汉
公司：长江数科`, jobs: [["Java开发工程师","长江数科","武汉","12-18K",""]] },
  { name: "y02 team list in one JD", text: `星火科技招聘前端开发工程师
上海 25-40K
团队：前端开发工程师3人、后端开发工程师5人、产品经理1人
要求：
1、3年以上React经验
2、熟悉工程化
详情 https://s.example.com/1`, jobs: [["前端开发工程师","星火科技","上海","25-40K","https://s.example.com/1"]] },
  { name: "y03 two links for one job", text: `飞鸟云 资深后端开发 深圳 40-55K
岗位链接：https://f.example.com/job/1

公司官网：https://f.example.com`, jobs: [["资深后端开发","飞鸟云","深圳","40-55K","https://f.example.com/job/1"]] },
  { name: "y04 report line", text: `后端架构师（向CTO汇报）
微光科技 上海 50-65K

下属：资深后端开发 4人、测试工程师 2人
期权另谈，去年平均 5-10万`, jobs: [["后端架构师（向CTO汇报）","微光科技","上海","50-65K",""]] },
  // ---- pages with traps
  { name: "q01 early careers", text: `Home
Early Careers
Join now
Sign in
Software Engineer
Dublin, Ireland
Full time
Apply now
Job description
Build internal tools with a small team.
Requirements
Two years with Java.
Similar jobs
Data Engineer
Privacy policy`, jobs: [["Software Engineer","","Dublin, Ireland","",""]] },
  { name: "q02 seasonal headline", text: `2027届全球校园招聘
首页
加入人才库
硬件测试工程师
东莞
校招
申请职位
岗位职责
负责硬件可靠性测试；
输出测试报告。
任职要求
电子类相关专业；
2027届毕业生。
相似职位
结构工程师`, jobs: [["硬件测试工程师","","东莞","",""]] },
  { name: "q03 privacy beside the system", text: `首页
社会招聘
仓储主管
天津
全职
投递简历
岗位职责
负责仓库日常管理；
盘点与报表。
任职要求
3年以上仓储经验；
会用WMS。
隐私政策 · 飞书招聘
津ICP备2020000000号 | 北森`, jobs: [["仓储主管","","天津","",""]] },
  { name: "q04 region headline", text: `中国区社会招聘
春季校园招聘
职位搜索
质量工程师
宁波
全职
申请
岗位职责
负责来料检验；
跟进质量改善。
任职要求
熟悉ISO9001；
本科以上。
加入对比`, jobs: [["质量工程师","","宁波","",""]] },
  { name: "q05 explore careers", text: `Explore careers
Student Careers
Life at work
Accountant
Austin, TX
Apply
About the role
Close the books each month.
Qualifications
CPA preferred.
Join today
More jobs
Tax Analyst`, jobs: [["Accountant","","Austin, TX","",""]] },
  { name: "q06 headhunter page", text: `锐仕方达人才科技集团
首页
职位详情
供应链总监
上海
80-120万
投递简历
职位描述
客户为国内知名快消企业；
负责供应链战略规划。
任职要求
10年以上供应链经验；
有快消背景。
© 锐仕方达人才科技集团有限公司 版权所有`, jobs: [["供应链总监","","上海","80-120万",""]] },
  { name: "q07 vendor-only footer", text: `首页
职位
法务经理
南京
全职
投递
岗位职责
负责合同审核；
处理诉讼。
任职要求
通过法考；
5年以上经验。
Copyright © 2026 北京希瑞亚斯科技有限公司 版权所有
Moka招聘管理系统`, jobs: [["法务经理","","南京","",""]] },
  { name: "q08 other company customer list", text: `我们的客户
腾讯 阿里巴巴 字节跳动
首页
职位
客户成功经理
北京
20-30K
立即投递
职位描述
服务字节跳动等头部客户；
推动续约。
任职要求
3年以上客户成功经验；
有腾讯工作经历加分。
© 2026 北京蓝海云链科技有限公司 版权所有`, jobs: [["客户成功经理","","北京","20-30K",""]] },
];

const ROUND_THREE: ReviewSample[] = [
  { name: "r01 shared place, one job elsewhere", text: `公司：云杉仓配科技
工作地点：深圳

一、后端开发工程师
任职要求：
1、熟悉 Go

二、测试工程师
工作地点：上海
任职要求：
1、熟悉接口测试`, jobs: [["后端开发工程师","云杉仓配科技","深圳","",""],["测试工程师","云杉仓配科技","上海","",""]] },
  { name: "r02 section per company", text: `【沧海支付】
1. 高级Go工程师 杭州 35-50K
2. 前端开发工程师 杭州 25-40K

【飞鸟云】
1. 资深后端开发 深圳 40-55K
2. SRE工程师 深圳 35-50K`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K",""],["前端开发工程师","沧海支付","杭州","25-40K",""],["资深后端开发","飞鸟云","深圳","40-55K",""],["SRE工程师","飞鸟云","深圳","35-50K",""]] },
  { name: "r03 link above, dense, no blanks", text: `https://j.example.com/11
沧海支付｜高级Go工程师｜杭州｜35-50K
https://j.example.com/12
飞鸟云｜资深后端开发｜深圳｜40-55K
https://j.example.com/13
微光科技｜后端架构师｜上海｜50-65K`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K","https://j.example.com/11"],["资深后端开发","飞鸟云","深圳","40-55K","https://j.example.com/12"],["后端架构师","微光科技","上海","50-65K","https://j.example.com/13"]] },
  { name: "r04 link below, dense, last without", text: `沧海支付｜高级Go工程师｜杭州｜35-50K
https://j.example.com/11
飞鸟云｜资深后端开发｜深圳｜40-55K
微光科技｜后端架构师｜上海｜50-65K
https://j.example.com/13`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K","https://j.example.com/11"],["资深后端开发","飞鸟云","深圳","40-55K",""],["后端架构师","微光科技","上海","50-65K","https://j.example.com/13"]] },
  { name: "r05 forwarded chat with replies", text: `张三 2026/12/24 18:02
有个岗位你看下
张三 2026/12/24 18:02
白鹭软件 测试开发工程师 南京 20-32K·13薪
李四 2026/12/24 18:05
南京不考虑
张三 2026/12/24 18:06
那这个呢 橙子出行 iOS开发工程师 北京 28-40K`, jobs: [["测试开发工程师","白鹭软件","南京","20-32K·13薪",""],["iOS开发工程师","橙子出行","北京","28-40K",""]] },
  { name: "r06 pay above name", text: `35-50K 高级Go工程师 沧海支付 杭州
40-55K 资深后端开发 飞鸟云 深圳`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K",""],["资深后端开发","飞鸟云","深圳","40-55K",""]] },
  { name: "r07 slash separated", text: `沧海支付/高级Go工程师/杭州/35-50K
飞鸟云/资深后端开发/深圳/40-55K`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K",""],["资深后端开发","飞鸟云","深圳","40-55K",""]] },
  { name: "r08 BOSS list copy", text: `高级Java开发工程师
深圳·南山区·科技园
25-45K·15薪
3-5年 本科
Java Spring MySQL
陈先生 技术经理
松鼠智能
人工智能 B轮 100-499人
Java架构师
深圳·福田区·车公庙
50-80K·16薪
5-10年 本科
分布式 微服务
黄女士 HRBP
河马物流
物流 C轮 500-999人`, jobs: [["高级Java开发工程师","","深圳·南山区","25-45K·15薪",""],["Java架构师","","深圳·福田区","50-80K·16薪",""]] },
  { name: "r09 one job, two shifts pay", text: `橘子互娱 客服主管 成都 8-12K
白班 8-10K
夜班 10-12K
https://o.example.com/1`, jobs: [["客服主管","橘子互娱","成都","8-12K","https://o.example.com/1"]] },
  { name: "r10 job then unrelated link", text: `飞鸟云 资深后端开发 深圳 40-55K https://f.example.com/1

顺便看看我们的产品介绍 https://f.example.com/product`, jobs: [["资深后端开发","飞鸟云","深圳","40-55K","https://f.example.com/1"]] },
  { name: "r11 english bullets with pay below", text: `Open roles:

• Product Designer, London
  £60k–£75k
  https://a.example.com/pd
• Data Engineer, Remote (UK)
  £70k–£85k
  https://a.example.com/de`, jobs: [["Product Designer","","London","£60k–£75k","https://a.example.com/pd"],["Data Engineer","","Remote","£70k–£85k","https://a.example.com/de"]] },
  { name: "r12 recruiter english prose", text: `Hi Maya, I'm a recruiter working with Tidewater Labs. They are hiring a Senior Data Scientist in Dublin, paying €85k - €100k. Interested?`, jobs: [["Senior Data Scientist","","Dublin","€85k - €100k",""]] },
  { name: "r13 two cities same role", text: `飞鸟云 产品经理 深圳 25-35K
飞鸟云 产品经理 成都 20-30K`, jobs: [["产品经理","飞鸟云","深圳","25-35K",""],["产品经理","飞鸟云","成都","20-30K",""]] },
  { name: "r14 unnamed employer and named mix", text: `1. 某大厂 推荐算法工程师 北京 60-90K
2. 上海某外资银行 数据分析师 25-40K
3. 小满金服 风控建模工程师 上海 35-55K`, jobs: [["推荐算法工程师","","北京","60-90K",""],["数据分析师","","","25-40K",""],["风控建模工程师","小满金服","上海","35-55K",""]] },
  { name: "r15 labels in one line, two jobs", text: `岗位：高级Go工程师 公司：沧海支付 地点：杭州 薪资：35-50K
岗位：资深后端开发 公司：飞鸟云 地点：深圳 薪资：40-55K`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K",""],["资深后端开发","飞鸟云","深圳","40-55K",""]] },
  { name: "r16 single labelled line", text: `岗位：高级Go工程师 | 公司：拾光笔记 | 地点：杭州 | 薪资：35-50K | 链接：https://s.example.com/8`, jobs: [["高级Go工程师","拾光笔记","杭州","35-50K","https://s.example.com/8"]] },
  { name: "r17 star city list", text: `深圳：
- 飞鸟云 资深后端开发 40-55K
- 飞鸟云 前端开发工程师 30-45K
杭州：
- 沧海支付 高级Go工程师 35-50K`, jobs: [["资深后端开发","飞鸟云","深圳","40-55K",""],["前端开发工程师","飞鸟云","深圳","30-45K",""],["高级Go工程师","沧海支付","杭州","35-50K",""]] },
  { name: "r18 employer mentioned as competitor", text: `欢迎字节跳动、美团背景 高级运营经理 上海 30-45K`, jobs: [["高级运营经理","","上海","30-45K",""]] },
  { name: "r19 former employer", text: `腾讯出来创业的团队招产品经理，深圳，25-40K`, jobs: [["产品经理","","深圳","25-40K",""]] },
  { name: "r20 serves big clients", text: `我们给美团做外包，招Java开发工程师，北京，15-22K`, jobs: [["Java开发工程师","","北京","15-22K",""]] },
  { name: "r21 near a place", text: `招行政前台，上班地点在腾讯大厦旁边，深圳，6-8K`, jobs: [["行政前台","","深圳","6-8K",""]] },
  { name: "r22 friend at company", text: `朋友在网易，他们组招游戏策划，杭州，20-35K`, jobs: [["游戏策划","","杭州","20-35K",""]] },
  { name: "r23 two companies one role", text: `百度、快手都在招算法工程师，北京，50-80K`, jobs: [["算法工程师","","北京","50-80K",""]] },
  { name: "r24 no pay city only", text: `【招聘】嵌入式软件工程师 苏州工业园区 星河汽车`, jobs: [["嵌入式软件工程师","星河汽车","苏州工业园区","",""]] },
  { name: "r25 daily pay intern", text: `【实习】数据分析实习生 百川银行 北京 200-300元/天 每周4天`, jobs: [["数据分析实习生","百川银行","北京","200-300元/天",""]] },
  { name: "r26 not a job at all", text: `今天面试怎么样？飞鸟云那边说下周给结果，后端开发工程师这个岗位竞争挺大的`, jobs: [["","","","",""]] },
  { name: "r27 page 51job", text: `前程无忧
首页 职位搜索 我的51Job
采购专员
7-10千·13薪
东莞-松山湖 | 3年经验 | 大专
申请职位
五险一金 周末双休
职位信息
负责供应商开发与询价；
跟踪采购订单。
职位要求
熟悉五金塑胶件采购；
会用ERP。
职能类别：采购专员
联系方式
上班地址：东莞松山湖园区
公司信息
东莞市嘉禾精密制造有限公司
民营 | 150-500人 | 机械/设备
无忧工作网 版权所有`, jobs: [["采购专员","东莞市嘉禾精密制造有限公司","东莞","7-10千·13薪",""]] },
  { name: "r28 page company in header menu", text: `远山数据
首页
关于远山
产品
新闻
招贤纳士
高级数据开发工程师
工作地点：厦门
岗位职责：
负责数据仓库建设；
优化离线任务。
任职要求：
熟悉Spark、Hive；
4年以上经验。
投递邮箱：hr@example.com
Copyright © 2018-2026 厦门远山数据科技有限公司 闽ICP备18000000号`, jobs: [["高级数据开发工程师","远山数据","厦门","",""]] },
  { name: "r29 zhihu article style", text: `大家好，我是飞鸟云的后端负责人。团队扩招，base深圳，后端开发工程师和测试工程师都要，薪资open，欢迎私信。`, jobs: [["","","深圳","",""]] },
  { name: "r30 pay 万/月 and 年薪", text: `瑞禾食品 华东区销售总监 上海 年薪60-80万
瑞禾食品 财务主管 上海 1.5-2万/月`, jobs: [["华东区销售总监","瑞禾食品","上海","60-80万",""],["财务主管","瑞禾食品","上海","1.5-2万/月",""]] },
];

const ROUND_FOUR: ReviewSample[] = [
  { name: "t01", text: `Hi～看到您在找新机会，我这边有几个岗位跟您分享：
① 金融科技公司 | 风控产品经理 | 上海陆家嘴 | 35-50K×16薪
② AI独角兽 | 大模型算法工程师 | 北京海淀 | 60-100K×16薪
③ 上市药企 | 临床项目经理 | 苏州园区 | 25-40K
方便的话加个微信详聊`, jobs: [["风控产品经理","","上海陆家嘴","35-50K×16薪",""],["大模型算法工程师","","北京海淀","60-100K×16薪",""],["临床项目经理","","苏州园区","25-40K",""]] },
  { name: "t02", text: `【深圳/广州】招聘信息汇总
1️⃣ 荔枝传媒 新媒体运营 广州 8-13K
2️⃣ 南洋医药 医药代表 深圳 10-20K
3️⃣ 智谷教育 数学老师 深圳 15-30K`, jobs: [["新媒体运营","荔枝传媒","广州","8-13K",""],["医药代表","南洋医药","深圳","10-20K",""],["数学老师","智谷教育","深圳","15-30K",""]] },
  { name: "t03", text: `岗位名称：Java高级开发
所属公司：青鸟物流
工作城市：武汉
薪酬范围：20-30K·14薪
岗位名称：测试工程师
所属公司：青鸟物流
工作城市：西安
薪酬范围：12-18K·14薪`, jobs: [["Java高级开发","青鸟物流","武汉","20-30K·14薪",""],["测试工程师","青鸟物流","西安","12-18K·14薪",""]] },
  { name: "t04", text: `公司急招以下岗位，工作地点均为上海张江：
- 固件工程师 25-40K
- 射频工程师 30-50K
- 结构工程师 20-35K
简历发 hr@example.com，邮件标题：姓名+岗位`, jobs: [["固件工程师","","","25-40K",""],["射频工程师","","","30-50K",""],["结构工程师","","","20-35K",""]] },
  { name: "t05", text: `内推｜星海证券2027届秋招
👉 量化研究员 上海 https://x.example.com/q
👉 IT开发工程师 深圳 https://x.example.com/i
内推码：XH66`, jobs: [["量化研究员","","上海","","https://x.example.com/q"],["IT开发工程师","","深圳","","https://x.example.com/i"]] },
  { name: "t06", text: `小王你好，我是飞鸟云的HR，想和你聊聊资深后端开发的机会，深圳，40-55K，有空吗`, jobs: [["资深后端开发","飞鸟云","深圳","40-55K",""]] },
  { name: "t07", text: `急！有没有会剪辑的，短视频剪辑师，杭州余杭，10-15K，明天就能面`, jobs: [["短视频剪辑师","","杭州余杭","10-15K",""]] },
  { name: "t08", text: `猎头推荐：某新能源车企智能座舱产品总监，上海嘉定，年包100-150万`, jobs: [["某新能源车企智能座舱产品总监","","上海嘉定","",""]] },
  { name: "t09", text: `1. 前端（Vue）- 云帆软件 - 南京 - 15-25K
2. 后端（Go）- 云帆软件 - 南京 - 20-30K
3. 产品 - 云帆软件 - 南京 - 15-25K`, jobs: [["前端（Vue）","云帆软件","南京","15-25K",""],["后端（Go）","云帆软件","南京","20-30K",""],["产品","云帆软件","南京","15-25K",""]] },
  { name: "t10", text: `朋友圈看到的：
松果科技招人啦！
后端开发工程师 2人 15-25K
UI设计师 1人 10-15K
坐标成都高新区
有意联系微信 songguo`, jobs: [["后端开发工程师","松果科技","","15-25K",""],["UI设计师","松果科技","成都高新区","10-15K",""]] },
  { name: "t11", text: `橙子出行-地图数据工程师-北京-25-45K-https://c.example.com/map
橙子出行-交易风控专家-杭州-50-80K-https://c.example.com/risk`, jobs: [["地图数据工程师","橙子出行","北京","25-45K","https://c.example.com/map"],["交易风控专家","橙子出行","杭州","50-80K","https://c.example.com/risk"]] },
  { name: "t12", text: `兄弟，瑞禾食品那个采购总监的岗位已经关了，现在有个新的：长风物流 华南区运营总监 广州 50-70K，要不要投？`, jobs: [["","","","50-70K",""]] },
  { name: "t13", text: `Forwarded:
Halcyon Maps — Machine Learning Engineer — Amsterdam — €75k–€95k
Quillpen — Founding Engineer — New York — $160k–$200k`, jobs: [["Machine Learning Engineer","","Amsterdam","€75k–€95k",""],["Founding Engineer","","New York","$160k–$200k",""]] },
  { name: "t14", text: `We have two openings on my team at Fernway Health:
1. Product Manager (London or remote) £65k-£80k
2. QA Engineer (Leeds) £45k-£55k`, jobs: [["Product Manager","","London","£65k-£80k",""],["QA Engineer","","Leeds","£45k-£55k",""]] },
  { name: "t15", text: `Store Manager
Pebble & Pine
Leeds, UK
£32,000 a year
Full-time

Shift Supervisor
Pebble & Pine
York, UK
£26,000 a year
Full-time`, jobs: [["Store Manager","","Leeds, UK","£32,000 a year",""],["Shift Supervisor","","York, UK","£26,000 a year",""]] },
  { name: "t16 page zhaopin", text: `智联招聘
首页 职位 校园
成都站
行政主管
8千-1.2万
成都-武侯区 3-5年 大专 招1人
立即投递
职位描述
行政管理 固定资产
负责公司行政事务与固定资产管理；
组织员工活动。
任职要求：
熟练使用办公软件；
有行政管理经验。
工作地点
成都武侯区天府三街
张女士 今日活跃
人事经理·成都云栖酒店管理有限公司
公司信息
成都云栖酒店管理有限公司
民营 100-299人 酒店
智联招聘 ©2026`, jobs: [["行政主管","成都云栖酒店管理有限公司","成都-武侯区","8千-1.2万",""]] },
  { name: "t17 page state enterprise notice", text: `江北水务集团2027年校园招聘公告
一、招聘岗位
给排水工程师 3名
财务专员 1名
二、应聘条件
1. 全日制本科及以上学历；
2. 专业对口。
三、报名方式
登录 https://hr.example.com 投递`, jobs: [["给排水工程师","江北水务集团","","","https://hr.example.com"],["财务专员","江北水务集团","","","https://hr.example.com"]] },
  { name: "t18 page indeed", text: `Skip to main content
Find jobs
Company reviews
Payroll Specialist
Harrow & Finch Ltd
Bristol BS1
£28,000 - £32,000 a year - Permanent, Full-time
Apply now
Job details
Pay
£28,000 - £32,000 a year
Job type
Permanent
Full job description
Run the monthly payroll for 300 staff.
Requirements
Two years in payroll.
Benefits
Pension
Report job`, jobs: [["Payroll Specialist","Harrow & Finch Ltd","","£28,000 - £32,000 a year",""]] },
  { name: "t19 long jd with company para", text: `关于我们
飞屿科技成立于2016年，专注户外影像设备，服务大疆、小米等客户。
岗位：结构工程师
base：东莞
职责：
1. 负责产品结构设计；
2. 跟进模具与试产。
要求：
1. 熟悉Creo；
2. 3年以上消费电子经验。
薪资：18-30K·14薪`, jobs: [["结构工程师","","东莞","18-30K·14薪",""]] },
  { name: "t20 two jobs then contact link", text: `沧海支付 高级Go工程师 杭州 35-50K
飞鸟云 资深后端开发 深圳 40-55K
统一投递入口 https://t.example.com/form`, jobs: [["高级Go工程师","沧海支付","杭州","35-50K",""],["资深后端开发","飞鸟云","深圳","40-55K","https://t.example.com/form"]] },
  { name: "t21 numbered with explanation lines", text: `1、银杏资本 投资经理（医疗方向） 北京 30-50K
看重一级市场经验，团队12人
2、银杏资本 法务经理 北京 25-40K
需要通过法考
3、蓝天机械 海外销售经理 无锡 15-30K
英语流利，能出差`, jobs: [["投资经理（医疗方向）","银杏资本","北京","30-50K",""],["法务经理","银杏资本","北京","25-40K",""],["海外销售经理","蓝天机械","无锡","15-30K",""]] },
  { name: "t22 same line many jobs", text: `微光科技在招：后端架构师、前端开发工程师、产品经理，base上海，薪资20-60K`, jobs: [["","","上海","20-60K",""]] },
  { name: "t23 traditional", text: `香港 海港金融 合規主任 HK$35,000 - HK$45,000`, jobs: [["合規主任","","香港","HK$35,000 - HK$45,000",""]] },
  { name: "t24 title with dept", text: `飞鸟云·云存储事业部 招 存储研发工程师 深圳/杭州 35-60K`, jobs: [["存储研发工程师","飞鸟云","深圳/杭州","35-60K",""]] },
  { name: "t25 not this company", text: `替同学问：有做跨境支付的公司吗？他是高级产品经理，在上海，现在30K`, jobs: [["","","","",""]] },
  { name: "t26 internship", text: `【实习】飞梭物流 | 供应链分析实习生 | 上海 | 180/天 | 6个月以上`, jobs: [["供应链分析实习生","飞梭物流","上海","",""]] },
  { name: "t27 offer of referral w/ mail", text: `海豚音乐内推啦：音频算法工程师 / 客户端开发工程师，深圳南山，简历发我 cv@example.com`, jobs: [["","","","",""]] },
  { name: "t28 hr wechat labelled mixed", text: `职位：资深UI设计师
行业：互联网医疗
地点：杭州（可远程）
薪资：25-35K*15
公司：春风医疗（C轮）
联系：王经理`, jobs: [["资深UI设计师","春风医疗（C轮）","杭州（可远程）","25-35K",""]] },
  { name: "t29 page: Workday styled zh", text: `跳转到主要内容
博海重工招聘
搜索职位
焊接工程师
申请
地点
江苏省-南通市
时间类型
全职
发布日期
3 天前发布
职位描述
负责焊接工艺评定；
现场技术支持。
任职要求
熟悉ASME标准；
5年以上经验。
© 2026 Workday, Inc.`, jobs: [["焊接工程师","博海重工","南通市","",""]] },
  { name: "t30 page with a news item", text: `星河汽车
新闻：星河汽车与宁德时代签署合作协议
首页
职位
电池系统工程师
宜宾
全职
投递简历
岗位职责
负责电池包系统设计；
对接宁德时代等供应商。
任职要求
熟悉BMS；
3年以上经验。`, jobs: [["电池系统工程师","星河汽车","","",""]] },
];

/** Found in the window of the app. */
const ROUND_FIVE: ReviewSample[] = [
  { name: "w01 page with a city no list has", text: `星河汽车校园招聘
首页
社会招聘
校园招聘
电池系统工程师
宜宾市 | 研发类 | 全职
投递简历
职位详情
岗位职责
1. 负责电池包系统设计；
2. 对接宁德时代等供应商。
任职要求
1. 熟悉BMS；
2. 本科及以上学历。
© 2026 星河汽车 版权所有
北森招聘提供技术支持`, jobs: [["电池系统工程师","星河汽车","宜宾市","",""]] },
  { name: "w02 not every 市 is a city", text: `门店市场经理
连锁超市 | 去年上市
岗位职责
1. 开拓下沉市场；
任职要求
1. 熟悉本地门市`, jobs: [["门店市场经理","","","",""]] },
  { name: "w03 a list of skills names no job", text: `1. 熟悉前端开发
2. 精通后端开发
3. 对接设计师`, jobs: [["","","","",""]] },
];

/** Written after everything above passed, to look for values given to the wrong job. */
const ROUND_SIX: ReviewSample[] = [
  { name: "u01", text: `我是做招聘的，想和你聊聊产品经理的机会，上海，30-45K`, jobs: [["产品经理","","上海","30-45K",""]] },
  { name: "u02", text: `我是朋友介绍来的HR，有个测试工程师的岗位，杭州`, jobs: [["测试工程师","","杭州","",""]] },
  { name: "u03", text: `春季校招开始了！
1. 软件工程师 西安 20-30K
2. 硬件工程师 成都 18-28K`, jobs: [["软件工程师","","西安","20-30K",""],["硬件工程师","","成都","18-28K",""]] },
  { name: "u04", text: `团队急招啦
1. Go开发工程师 北京 30-50K
2. 前端开发工程师 北京 25-40K`, jobs: [["Go开发工程师","","北京","30-50K",""],["前端开发工程师","","北京","25-40K",""]] },
  { name: "u05", text: `【内推】字节跳动 数据分析师 北京 25-40K https://a.example.com/1
【内推】数据产品经理 上海 30-50K
【内推】腾讯 后台开发工程师 深圳 30-60K https://a.example.com/3`, jobs: [["数据分析师","字节跳动","北京","25-40K","https://a.example.com/1"],["数据产品经理","","上海","30-50K",""],["后台开发工程师","腾讯","深圳","30-60K","https://a.example.com/3"]] },
  { name: "u06", text: `公司：海风传媒
1. 新媒体编辑 厦门 7-10K
2. 视频剪辑师 福州 8-12K（公司：榕树影业）
3. 平面设计师 泉州 6-9K`, jobs: [["新媒体编辑","海风传媒","厦门","7-10K",""],["视频剪辑师","榕树影业","福州","8-12K",""],["平面设计师","海风传媒","泉州","6-9K",""]] },
  { name: "u07", text: `后端开发工程师
30-50K
竞品公司：蓝鲸软件、飞鸟云背景优先
地点：杭州`, jobs: [["后端开发工程师","","杭州","30-50K",""]] },
  { name: "u08", text: `甲方：华为
岗位：驻场测试工程师
地点：东莞
薪资：12-18K`, jobs: [["驻场测试工程师","","东莞","12-18K",""]] },
  { name: "u09", text: `1. 算法工程师 上海 40-60K
投递：https://a.example.com/algo
2. 数据工程师 上海 30-50K
投递：https://a.example.com/data
3. 产品经理 上海 30-45K`, jobs: [["算法工程师","","上海","40-60K","https://a.example.com/algo"],["数据工程师","","上海","30-50K","https://a.example.com/data"],["产品经理","","上海","30-45K",""]] },
  { name: "u10", text: `https://a.example.com/algo
算法工程师 上海 40-60K

https://a.example.com/data
数据工程师 上海 30-50K`, jobs: [["算法工程师","","上海","40-60K","https://a.example.com/algo"],["数据工程师","","上海","30-50K","https://a.example.com/data"]] },
  { name: "u11", text: `上海
前端开发工程师 25-40K
后端开发工程师 30-50K
深圳
测试工程师 15-25K`, jobs: [["前端开发工程师","","上海","25-40K",""],["后端开发工程师","","上海","30-50K",""],["测试工程师","","深圳","15-25K",""]] },
  { name: "u12", text: `现在在阿里做运营，想换到教育行业，看到你发的课程顾问岗位，杭州，还招吗？`, jobs: [["","","","",""]] },
  { name: "u13 page nav employer", text: `前程无忧
职位搜索
人才招聘
薪酬福利
会计主管
1-1.5万·13薪
苏州-工业园区
职位信息
负责总账与报税。
任职要求：
会计从业三年以上。
联系方式
上班地址：苏州工业园区星湖街
公司信息
苏州星桥医疗器械有限公司
© 前程无忧`, jobs: [["会计主管","苏州星桥医疗器械有限公司","苏州-工业园区","1-1.5万·13薪",""]] },
  { name: "u14 page client", text: `锐聘猎头
首页
找工作
首席财务官
上海
150-250万/年
职位描述
我们的客户是一家上市医药集团，总部在苏州。
任职要求
CPA；
10年以上经验。`, jobs: [["首席财务官","","上海","150-250万/年",""]] },
  { name: "u15", text: `Recruiting for two clients:
1) Site Engineer - Dublin - €45k-€60k
2) Quantity Surveyor - Cork - €50k-€65k`, jobs: [["Site Engineer","","Dublin","€45k-€60k",""],["Quantity Surveyor","","Cork","€50k-€65k",""]] },
  { name: "u16", text: `Hi! Quillpen just raised a Series B. My friend at Fernway Health says they need a Nurse Manager in Leeds, £45k. Interested?`, jobs: [["","","","",""]] },
  { name: "u17", text: `1. 出纳 南京 6-8K
2. 已招满
3. 审计专员 南京 8-12K`, jobs: [["出纳","","南京","6-8K",""],["审计专员","","南京","8-12K",""]] },
  { name: "u18", text: `小程序开发 杭州 15-25K
小红书运营 杭州 10-15K
抖音主播 杭州 8-20K`, jobs: [["小程序开发","","杭州","15-25K",""],["小红书运营","","杭州","10-15K",""],["抖音主播","","杭州","8-20K",""]] },
  { name: "u19", text: `【杭州】【双休】【五险一金】招聘客服专员 5-8K`, jobs: [["客服专员","","杭州","5-8K",""]] },
  { name: "u20", text: `岗位：运营专员
工作地点：总部在北京，实际办公在天津
薪资面议`, jobs: [["运营专员","","总部在北京，实际办公在天津","面议",""]] },
  { name: "u21", text: `市场部招市场专员，设计部招UI设计师，都在广州`, jobs: [["","","","",""]] },
  { name: "u22", text: `1、嵌入式工程师 深圳 25-40K
要求：做过大疆、影石的项目优先
2、结构工程师 东莞 20-30K
要求：熟悉Creo`, jobs: [["嵌入式工程师","","深圳","25-40K",""],["结构工程师","","东莞","20-30K",""]] },
  { name: "u23 table", text: `岗位\t城市\t公司\t薪资
Java开发\t成都\t青橙数科\t15-25K
测试\t\t青橙数科\t10-15K
产品经理\t重庆\t\t18-28K`, jobs: [["Java开发","青橙数科","成都","15-25K",""],["测试","青橙数科","","10-15K",""],["产品经理","","重庆","18-28K",""]] },
  { name: "u24", text: `云杉仓配春招
仓储主管 宁波 10-15K
联系人：李经理
叉车司机 宁波 6-9K
联系人：王经理`, jobs: [["仓储主管","","宁波","10-15K",""],["叉车司机","","宁波","6-9K",""]] },
  { name: "u25", text: `有意请投 https://a.example.com/form
1. 律师助理 北京 8-12K
2. 法务专员 北京 10-15K`, jobs: [["律师助理","","北京","8-12K",""],["法务专员","","北京","10-15K",""]] },
];

export const REVIEW_SAMPLES: ReviewSample[] = [...ROUND_ONE, ...ROUND_TWO, ...ROUND_THREE, ...ROUND_FOUR, ...ROUND_FIVE, ...ROUND_SIX];
