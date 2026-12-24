/**
 * Names of common roles in both languages. Sites in China list jobs in Chinese and most others in
 * English, so one search has to ask each of them in its own words. The longest entry wins.
 */
export const ROLE_WORDS: ReadonlyArray<readonly [zh: string, en: string]> = [
  ["产品经理", "product manager"], ["产品运营", "product operations"], ["产品助理", "product associate"],
  ["产品设计", "product design"], ["产品", "product"],
  ["项目经理", "project manager"], ["项目管理", "project management"],
  ["用户运营", "user operations"], ["内容运营", "content operations"], ["社群运营", "community manager"],
  ["新媒体运营", "social media"], ["新媒体", "social media"], ["运营", "operations"],
  ["数据分析师", "data analyst"], ["数据分析", "data analyst"], ["数据科学家", "data scientist"], ["数据科学", "data scientist"],
  ["数据工程师", "data engineer"], ["数据开发", "data engineer"], ["商业分析", "business analyst"],
  ["前端工程师", "frontend engineer"], ["前端开发", "frontend engineer"], ["前端", "frontend"],
  ["后端工程师", "backend engineer"], ["后端开发", "backend engineer"], ["后端", "backend"],
  ["全栈", "full stack"], ["客户端", "mobile engineer"], ["安卓", "android"], ["嵌入式", "embedded"],
  ["算法工程师", "machine learning engineer"], ["算法", "machine learning"], ["机器学习", "machine learning"],
  ["人工智能", "ai"], ["大模型", "llm"], ["软件工程师", "software engineer"], ["软件开发", "software engineer"],
  ["测试工程师", "qa engineer"], ["测试开发", "test engineer"], ["测试", "qa"], ["运维", "devops"], ["网络安全", "security engineer"],
  ["硬件工程师", "hardware engineer"], ["硬件", "hardware"], ["芯片", "chip design"], ["机械工程师", "mechanical engineer"],
  ["电气工程师", "electrical engineer"], ["工艺工程师", "process engineer"], ["工程师", "engineer"],
  ["交互设计", "ux designer"], ["用户体验", "ux"], ["视觉设计", "visual designer"], ["平面设计", "graphic designer"],
  ["游戏策划", "game designer"], ["设计师", "designer"], ["设计", "design"],
  ["市场营销", "marketing"], ["品牌", "brand"], ["市场", "marketing"], ["公关", "public relations"], ["增长", "growth"],
  ["商务拓展", "business development"], ["商务", "business development"], ["销售", "sales"], ["客户经理", "account manager"],
  ["客户成功", "customer success"], ["客服", "customer service"], ["电商", "e-commerce"], ["采购", "procurement"],
  ["供应链", "supply chain"], ["物流", "logistics"], ["人力资源", "human resources"], ["招聘", "recruiter"],
  ["财务", "finance"], ["会计", "accountant"], ["审计", "audit"], ["税务", "tax"], ["风控", "risk"], ["合规", "compliance"],
  ["法务", "legal counsel"], ["律师", "lawyer"], ["投资", "investment"], ["行业研究", "research analyst"], ["研究员", "researcher"],
  ["咨询顾问", "consultant"], ["咨询", "consulting"], ["战略", "strategy"], ["行政", "administrative"], ["翻译", "translator"],
  ["编辑", "editor"], ["记者", "journalist"], ["教师", "teacher"], ["护士", "nurse"], ["医生", "doctor"], ["药学", "pharmacist"],
  ["管培生", "management trainee"], ["实习生", "intern"], ["实习", "intern"], ["应届生", "graduate"], ["校招", "graduate"],
  ["助理", "assistant"], ["总监", "director"], ["高级", "senior"], ["资深", "senior"],
];
