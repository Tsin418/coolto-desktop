import { readableText } from "../../../browser/plain-words.js";

/**
 * What the assistant may press by its words. Everything it knows stands here, for all sites and
 * languages; a text that is not described is left to the user. The whole text has to match.
 *
 * `look` shows something. `turn` pages through a list or a calendar. `reset` empties the filters.
 * `leave` closes or goes back. `no` declines what a window asks. `edit` opens a part of the form.
 * `save` keeps a draft or a part. `file` opens the file dialog. `ok` takes what a picker shows.
 * `next` goes on in a form and `skip` passes a step; whether more steps follow is judged elsewhere.
 * `name` only names a part of the page, such as "工作经历" or "投递记录", and so shows it. `state` is a
 * list of what is in that state: "已投递". `again` loads what did not load. `refuse` declines cookies.
 */
export type SafeWords = "look" | "turn" | "reset" | "leave" | "no" | "edit" | "save" | "file" | "ok" | "next" | "skip" | "name" | "state" | "again" | "refuse";

/** The parts of an application form, `{part}` below. */
const PART = [
  "(?:教育|学习|工作|实习|项目|学生工作|学生干部|社团|社会实践|实践|志愿服务|培训|科研|竞赛|比赛)(?:经历|经验|背景|活动|履历|情况|信息|成果)?",
  "(?:校园|校内|在校|志愿者?|海外|投资|创业|获奖|从业|任职|留学|交换)(?:经历|经验|活动|职务|情况|信息)",
  "(?:奖项|奖励|荣誉|(?:资格|语言|技能|获奖|职业)?证[书照]|(?:外语|语言|专业)?(?:能力|技能)|语言|外语|语种|作品集?|论文|专利|著作|家庭(?:成员|情况|信息|关系)|社会关系)",
  "(?:求职意向|求职期望|(?:期望|意向)(?:职位|岗位|工作|城市|行业|地点)|自我(?:评价|介绍|描述)|个人(?:优势|信息|资料|简介|总结|主页)|(?:基本|附加|其他|补充|详细)(?:信息|资料))",
  "(?:(?:作品|项目)?(?:链接|网址)|社交(?:账号|主页)|(?:技能)?标签|经历|经验|信息|内容|资料|履历|选项|答案|(?:在线|附件)?简历|附件|学[历位]|项|条)",
  "(?:(?:work|professional|project|volunteer(?:ing)?|internship|research|leadership|employment|relevant) )?(?:experiences?|histor(?:y|ies))",
  "(?:education|school|degree|employment|employer|job|position|project|internship|skill|language|certificat(?:e|ion)|licen[sc]e|award|honou?r|publication|patent|reference|referee|activit(?:y|ie)|course|training|achievement)s?",
  "(?:website|link|url|portfolio|social (?:profile|link|account)|profile|summary|section|entry|item|row|line|field|answer|personal (?:information|details|info)|basic info(?:rmation)?|preference|detail)s?",
  "(?:学歴|職歴|資格|スキル|語学|経歴|プロジェクト|実績|自己PR|志望動機|項目)", "(?:학력|경력|자격증|어학|프로젝트|활동|수상|포트폴리오|기술|항목)(?: ?사항)?",
];
/** People and ways to reach them. In the form they are the user's; to look at them elsewhere may ask the employer. */
const PERSON = [
  "(?:紧急)?联系(?:人|方式)(?:信息)?", "推荐人|证明人|介绍人", "(?:emergency )?contacts?(?: (?:information|details|info|person))?", "(?:phone(?: number)?|e-?mail(?: address)?|address(?:es)?)",
  "緊急連絡先|推薦者", "비상 ?연락처|추천인",
];
/** What jobs and forms are chosen and filtered by, `{ask}` below. */
const ASK = [
  "(?:期望|意向|目标|所在|现居|工作|目前|最高)?(?:职位|岗位|职能|行业|城市|地区|区域|省份|地点|月薪|薪资|薪酬|年薪|学历|专业|学校|院校|国家)(?:类型|类别|性质|待遇|范围|要求|领域|水平|名称)?", "(?:工作|招聘|雇佣|公司|企业)(?:经验|年限|性质|类型|规模)",
  "融资(?:阶段|情况)|经验(?:要求)?|职级|部门|技能|标签|日期|时间|年份|月份|语种|证书|性质", "(?:(?:job|work|employment|company|experience|salary|education|date) )?(?:location|department|team|category|categories|salary|level|type|range|size|industry|function|posted|date|country|city|region|state|major|degree|university|college|school)s?",
];
/** Something to read, `{text}` below. */
const TEXT = [
  ...PART,
  "(?:职位|岗位|工作|公司|企业|部门|团队|福利|薪资|招聘|面试|测评|笔试|申请|投递|填写|简历|隐私|用户|产品)?(?:描述|职责|要求|详情|介绍|信息|简介|地点|地址|流程|进度|安排|说明|须知|指南|指引|帮助|规则|政策|声明|协议|条款|公告)",
  "(?:(?:投递|申请|应聘|沟通|预约|面试|浏览|搜索|测评|历史|操作)?记录|(?:相关|相似|类似|同类|附近|最新|推荐|更多|全部|其他|热门|在招|所有)?(?:职位|岗位|职缺|公司|城市)|(?:职位|岗位|搜索)?(?:列表|结果)|(?:填写|参考|优秀|回答|简历)?(?:示例|样例|范例|模板|范文)|(?:公司|企业|雇主)?(?:主页|官网|网站|相册|动态|评价)|图片|大图|照片|地图|常见问题|问题|评论|历史|状态|日志|筛选条件|筛选项?|条件|正文|原文|全文|文字|文本|字段)",
  "(?:job |role |company |team |full |application |original |my |your )?(?:descriptions?|details?|info(?:rmation)?|requirements?|responsibilit(?:y|ies)|qualifications|benefits|perks|overview|status|history|instructions|guide(?:lines)?|examples?|help|faqs?|terms|(?:privacy )?(?:policy|notice))",
  "(?:(?:similar|related|open|other|recommended|all|current|career) )?(?:jobs?|roles?|positions?|openings?|opportunit(?:y|ies)|vacanc(?:y|ies)|teams?|departments?|results?|options?|filters?|locations?|cities|companies|photos?|images?|map|text|content|list|questions?|answers?|comments?|resume|cv|template|steps)",
  "(?:开始|结束|截止|出生|毕业|入学|入职|离职|到岗|面试|笔试|发布|更新)(?:时间|日期|地点)|(?:申请|投递|报名|预约|举报|签约|应聘|认证)(?:记录|须知|说明|指南|规则|流程|进度|状态|历史|要求|条件|主体)|我的(?:投递|申请|简历|收藏|信息|资料)|(?:收藏|关注|浏览过|看过|投递过|申请过|沟通过|感兴趣)的(?:职位|岗位|公司|企业)|(?:屏蔽词|账号|隐私|语言|通知|简历)设置",
  "(?:start|end|graduation|birth|interview) date|(?:my|your) (?:experience|information|applications|jobs|documents|profile)|application questions|saved jobs|privacy notice|account settings|(?:life|working|careers) (?:at|in) [a-z0-9]+(?: [a-z0-9]+)?",
  "(?:求人|募集要項|仕事内容|会社|一覧|結果|条件|写真|地図)(?:情報|概要|詳細)?", "(?:채용|공고|기업|회사|직무|목록|결과|조건|사진|지도)(?: ?(?:정보|내용|상세))?",
];
const ALL = "(?:(?:该|此|本|这家?)(?:公司|企业|部门|团队)|全部|更多|所有|完整|剩余|其他|其余|这些|该|此|本|当前|相关|详细|的)*";
const ALL_EN = "(?: (?:the|this|my|your|our|all|more|less|fewer|full|other|remaining|these|complete))*";
const ONE = "(?:另?一[段条个项份组行所门张]|新的?)*";
const ONE_EN = "(?: (?:an?|the|this|my|your|another|new|more|one|other))*";

const WORDS: Record<SafeWords, readonly string[]> = {
  look: [
    `(?:展开|收起|折叠|查看|检视|浏览|阅读|了解|预览|放大|再看)${ALL}(?:{text}){0,2}`, `(?:请)?(?:选择|切换|更换)(?:您|你|我)?的?{ask}`, "开始填写(?:申请表|表单|问卷|{part})?",
    "(?:查看|浏览)? ?(?:ta|他|她|hr|招聘者|该公司|公司)? ?(?:正在|最新|最近)?(?:在招|招聘|发布)的?(?:全部|所有|其他|更多)*(?:职位|岗位)", "换一[批换组]|换个推荐",
    "(?:播放|暂停|继续播放|重新播放|重播)(?:公司|职位|岗位|团队)?(?:介绍|宣传)?(?:视频|音频|录音|动画|片)?|(?:play|pause|replay|mute|unmute)(?: (?:the )?(?:video|audio|clip|recording))?", "(?:切换)?语言|(?:简体|繁体)?中文|英文|english(?: \\([a-z]{2,3})?|language|日本语|한국어|français|deutsch|español", `(?:显示|隐藏|打开|切换)${ALL}(?:更多|全部|筛选|目录|菜单|地图|大图|详情|说明|内容|文字|选项|描述|列表|{text})`, "(?:显示|隐藏)全部",
    "(?:收起|展开|显示|隐藏|打开|关闭|切换)(?:侧边?栏|导航栏?|面板|目录|菜单|筛选栏?|工具栏)", "关于(?:我们|{text})", "about(?: (?:the|this|our|us|company|team|role|job|position))+",
    "(?:加载|载入)?更多(?:{text}|操作|设置)?", "(?:加载|载入)全部", "全部(?:{text})?", "详情|目录|菜单|帮助|常见问题|大图|全屏|退出全屏|放大|缩小", "(?:回到|返回|去)?顶部",
    "(?:去)?(?:搜[索寻]|搜一下|搜一搜|查询|查找|检索|筛选)(?:{text}|学校|专业|院校|关键[词字])?", "(?:高级|更多)(?:筛选|搜索)", "应用筛选", "(?:清空|清除|重置|取消)(?:所有|全部)?(?:筛选|搜索)?(?:条件|筛选|搜索|历史搜索)",
    "(?:按)?(?:时间|薪资|相关度|距离|热度|(?:发布|更新)时间)(?:排序|优先|从?[高低新旧近远]到[高低新旧近远])?", "(?:综合|默认|智能|最新|最热|最近)(?:排序|发布|优先|职位|岗位)?", "排序(?:方式)?",
    "社招|校招|实习|职位|岗位|公司|社会招聘|校园招聘|实习生招聘|首页|在招职位",
    `(?:show|view|see|read|display|expand|collapse|toggle|hide)${ALL_EN}(?: {text}| menu| sidebar)?`, `(?:explore|browse|discover)${ALL_EN} {text}`, `(?:show|view|see|hide)${ALL_EN} {ask} (?:details|info(?:rmation)?|options|filters?)`, `(?:select|choose|pick)(?: (?:an?|the|your))? {ask}`, "(?:load|read|learn|see) more(?: {text})?", "more(?: (?:{text}|actions))?", "less|details|menu|home|overview", "all(?: {text})?", "(?:quick )?preview(?: {text})?",
    "(?:open|view) (?:(?:on|in) )?(?:the )?(?:menu|calendar|preview|details|map)", "(?:search|find)(?: (?:for )?{text})?", "(?:advanced |more )?(?:filters?|search)", "filter(?: by(?: [a-z ]{1,20})?)?", "sort(?: by(?: [a-z ]{1,30})?)?", "(?:clear|reset|remove)(?: all)? (?:filters?|search)", "(?:most )?(?:recent|relevant|newest|latest|relevance)",
    "back to top", "zoom (?:in|out)", "(?:enter |exit )?full ?screen",
    "(?:もっと|さらに)(?:見る|読む|表示(?:する)?)", "(?:すべて|全て)(?:を)?(?:見る|表示(?:する)?)", "(?:{text}(?:を)?)?(?:詳細|詳しく)?(?:を)?(?:見る|表示(?:する)?)", "詳細|一覧|プレビュー|並べ替え|折りたたむ", "(?:求人を)?検索(?:する)?", "絞り込み?(?:検索|条件)?", "展開(?:する)?", "(?:条件を)?クリア",
    "(?:{text} ?)?(?:더 ?보기|자세히(?: ?보기)?|상세 ?보기|전체 ?보기|모두 ?보기|보기)", "펼치기|접기|정렬|미리 ?보기", "(?:{text} ?)?검색(?:하기)?", "필터(?: ?초기화)?",
  ],
  turn: [
    "[上下]一?[页张]", "[上下]一个", "[上下](?:一)?个?[月周]", "[上下]一?年", "[前后]一[天年月页]", "首页|尾页|末页|第一页|最后一页|今天", "第?\\d{1,4}页?",
    "(?:go to )?(?:the )?(?:next|previous|prev|first|last)(?: (?:page|month|year|week|day|slide|image|photo|picture|results?))?", "(?:go to )?page \\d{1,4}", "today",
    "(?:次|前|最初|最後)の(?:ページ|月|年|週)", "次へ|前へ|翌月|前月|翌年|前年", "(?:다음|이전)(?: ?(?:페이지|달|해|주))?",
  ],
  reset: ["重置|清空|全部清空|恢复默认", "reset", "clear(?: all)?", "リセット", "초기화"],
  leave: [
    "取消(?:编辑|修改|添加|新增|选择|上传|操作|搜索)?", "不再(?:提示|显示|提醒)", "关闭|关掉|关闭(?:窗口|弹窗|提示|页面|预览|菜单|筛选)", "(?:返回|回到|退回)(?:上一?[步页级]|首页|修改|编辑|填写|列表|{text}|继续编辑|检查)?", "上一[步题项]|上步|后退|回退",
    "(?:稍后|以后|下次|回头)(?:再说|再填|处理|完善|填写|提醒我?)?", "暂不(?:投递|申请|提交|需要|处理|填写|上传|完善|使用|设置|登录|开启|考虑|下载|安装|更新|升级|体验|评价|打开)?", "(?:返回|我要)?继续(?:编辑|修改)", "先不|不用了?|不需要|再想想|再看看|再逛逛", "我再(?:想想|看看|检查一下)",
    "(?:我)?(?:知道了|明白了?|了解了?)", "好的,?(?:我)?知道了", "(?:跳过|关闭|结束)(?:引导|教程|介绍)",
    "cancel(?: (?:edit(?:ing|s)?|changes|upload|selection))?", "close(?: (?:window|dialog|modal|menu|preview|popup|panel|this))?", "dismiss", "(?:(?:go )?back|return)(?: to (?:the |your |my )?(?:{text}|search|home(?:page)?|top|form|application(?: form)?|dashboard|editing|previous (?:page|step)))?", "previous step", "not (?:now|yet)", "(?:maybe |do (?:it|this) )?later", "remind me later", "no,? thanks", "got it|understood",
    "skip (?:the )?(?:tour|intro(?:duction)?|tutorial)", "end tour",
    "キャンセル(?:する)?", "閉じる|戻る|前に戻る|今はしない|わかりました", "前のステップ(?:へ)?", "(?:あと|後)で(?:する|入力)?", "취소(?:하기)?", "닫기|돌아가기", "뒤로(?: ?가기)?", "이전 ?단계", "나중에(?: ?하기)?",
  ],
  no: ["否|不|不是|不了|不要|暂不|不删除|不放弃|不离开", "留在(?:本|此|当前)?页面?", "no", "no,? (?:keep it|stay|go back)", "(?:stay|keep editing|continue editing)(?: (?:on this page|here))?", "いいえ", "아니[요오]"],
  edit: [
    `(?:点击)?(?:继续|再)?(?:添加|新增|增加|新建|添|加)${ONE}(?:{part}|{person})?`, "(?:去)?(?:编辑|修改|完善|补充|填写)(?:该|此|本|我的|更多)?(?:{part}|{person})?", "手动(?:填写|输入|添加)(?:{part})?",
    `add${ONE_EN}(?: (?:{part}|{person}))?`, `(?:edit|modify)${ONE_EN}(?: (?:{part}|{person}))`, "edit|modify", "(?:enter|fill in|add|type) (?:it )?manually", "new {part}",
    "(?:到|至)今|到现在|present|until now", "(?:{part}(?:を)?)?(?:追加|編集|修正|変更)(?:する)?", "(?:{part} ?)?(?:추가|편집|수정)(?:하기)?",
  ],
  save: [
    "(?:保存|储存|暂存)(?:草稿|修改|更改|编辑|进度|(?:本|此|该|这)一?(?:段|页|条|节|项|部分|模块)|{part})?", "(?:保存|储存|存)[为成]?草稿", "先保存|保存一下", "(?:保存|暂存)并(?:关闭|返回|预览|退出|继续(?:添加|新增)|再?(?:添加|新增))(?:[下另]?一?[段条个项])?",
    "save(?: (?:as )?(?:a |my )?drafts?| changes| progress| (?:this |my )?(?:section|entry|{part})| for later)?", "save (?:and|&) (?:close|return|preview|exit|finish later|add (?:another|more|new)(?: one)?)",
    "(?:下書き(?:を|として)?)?(?:一時)?保存(?:する)?", "(?:임시 ?)?저장(?:하기)?",
  ],
  file: [
    "(?:点击|重新|本地|从本地|继续)*(?:上传|选择|浏览|添加|更换|替换|选取|附上)(?:新的?|本地|其他|一份)*(?:附件|文件|作品集?|证书|照片|图片|头像|证件照|材料|成绩单|文档|档案|简历|履历|pdf)+", "(?:重新|点击|本地)?上传", "浏览|选文件",
    "(?:upload|attach|choose|select|browse|replace|change|add)(?: (?:an?|your|my|the|another|new|different|from|local))*(?: (?:files?|resume|cv|cover letter|resume/cv|documents?|attachments?|photos?|images?|portfolio|transcripts?|computer|device|pdf))+", "upload|attach|browse",
    "(?:(?:ファイル|履歴書|職務経歴書|写真)(?:を|の)?)?(?:選択|アップロード|添付)(?:する)?", "参照", "(?:(?:파일|이력서|사진) ?)?(?:선택|첨부|업로드)(?:하기)?", "찾아보기",
  ],
  ok: ["确[定认]|完成|选好了|好的?|确定选择|确认选择", "ok(?:ay)?|done|confirm|select", "決定|確定|選択する", "확인|완료|선택"],
  next: [
    "(?:(?:保存|暂存|确认)?[并,，&\\s]{0,2}(?:进入|去|前往|点击)?(?:下一(?:步|页|题|项|环节|部分)|下步|下页|继续(?:填写|下一步)?))(?:[:： -]{1,3}(?:填写|完善|核对|检查|预览)?{text})?",
    "(?:save (?:and|&) )?(?:next|continue|proceed)(?: (?:step|page|section|form))?(?:[: -]{1,3}{text}|[: -]{1,3}review| to (?:the |your )?(?:next (?:step|page|section)|review|{text}))?", "go to (?:the )?next (?:step|page|section)",
    "weiter|suivant|continuer|siguiente|continuar|avanti|volgende|próximo", "(?:保存して)?(?:次へ(?:進む)?|次に進む|続ける|次のステップへ?)", "(?:저장 ?(?:후|하고) ?)?(?:다음(?: ?단계)?|계속(?:하기)?)",
  ],
  skip: ["(?:先)?跳过(?:此步|这一?步|本步|该步)?", "skip(?: (?:for now|this(?: step)?|step))?", "スキップ(?:する)?", "건너뛰기"],
  name: ["{part}", "{text}", "{ask}"],
  state: ["已(?:投递|申请|提交|查看|读|沟通|面试|录用|拒绝|结束|关闭|完成|处理|收藏)|被查看|未读|(?:待|未)(?:投递|沟通|面试|处理|查看|回复)|(?:沟通|面试|进行|筛选|审核|处理)中|不合适|初筛|笔试|面试|录用|有效|无效|(?:收到的?|面试|笔试|沟通)邀请|沟通过", "applied|in (?:review|progress)|interview(?:ing|s)?|archived|rejected|offers?|active|inactive|closed|draft|unread|submitted"],
  again: ["重试|再试一次|重新加载|点击重试", "retry|try again|reload"],
  refuse: ["(?:全部|一律|都)?拒绝(?:所有|全部)?(?:非必[要需]的?)?(?: ?cookies?)?", "(?:仅|只)(?:接受|允许|使用|保留)?必[要需]的?(?: ?cookies?)?", "(?:reject|decline|refuse|deny)(?: (?:all|optional|non-essential|additional|non-necessary))?(?: cookies)?", "(?:accept |allow |use )?(?:only )?(?:necessary|essential|required)(?: cookies)?(?: only)?"],
};

const oneOf = (list: readonly string[]): string => `(?:${list.join("|")})`;
const FILLED: Record<string, string> = { part: oneOf(PART), person: oneOf(PERSON), text: oneOf(TEXT), ask: oneOf(ASK) };
const PATTERNS = (Object.entries(WORDS) as Array<[SafeWords, readonly string[]]>).map(([kind, list]) => ({
  // Written as the pages write them; both sides are then read the same way.
  kind, pattern: new RegExp(`^${readableText(oneOf(list).replace(/\{(part|person|text|ask)\}/gu, (_all, name: string) => FILLED[name]!))}$`, "iu"),
}));

/** Says how to press, and not what for. */
const POINTS_THERE = /^请?(?:点击|点此|点这里|点我|轻触)(?=\p{Script=Han}{2})|^(?:click|tap)(?: here)? to (?=\p{L})/iu;
const COUNT = /[(（[]\s*\d+\s*(?:[/／]\s*\d+)?\+?\s*[)）\]]/gu;
const NUMBER = /\s*\d+\+?\s*(?:个|条|项|份|段|家|位|件|개|건)?/gu;

/** What a button says without its counters, arrows and signs. */
export function bareWords(text: string): string {
  return text.replace(COUNT, "").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

const PEOPLE = new RegExp(readableText(oneOf(PERSON)), "iu");
/** "添加联系方式": a person or a way to reach one. */
export function saysPerson(text: string): boolean { return PEOPLE.test(text); }

const FORM_PART = new RegExp(`^${readableText(oneOf(PART))}$`, "iu");
/** "个人信息", "Work experience": a part of an application form. */
export function isFormPart(text: string): boolean { return FORM_PART.test(bareWords(text)); }

const ASKS_FOR = new RegExp(`^(?:(?:请)?(?:选择|切换|更换|设置|编辑|修改|添加)(?:您|你|我)?的?[^，。]{0,4}|(?:please )?(?:select|choose|pick|edit|set) (?:(?:an?|the|your|one|desired|current|preferred) )*)?${readableText(oneOf([...ASK, ...PART]))}$`, "iu");
/** What is picked there is told to others, or is the application itself. */
const NOT_ASKED = /面试|笔试|通话|沟通|招呼|简历|履历|附件|作品|录用|offer|投|\b(?:interview|call|resume|cv|attachment|portfolio)\b/iu;
/** "选择期望职位", "学历", "Select a location": what it opens is chosen from. */
export function asksFor(text: string): boolean { return ASKS_FOR.test(bareWords(text)) && !NOT_ASKED.test(text); }

/** The kinds of button a text is known as. "首页" is the first page and the home page. */
export function safeWordsOf(text: string): SafeWords[] {
  const bare = bareWords(text);
  if (!bare || bare.length > 60) return [];
  // "点击加载更多", "查看《隐私政策》"
  const plain = bare.replace(POINTS_THERE, "").replace(/[《》〈〉「」『』“”"]/gu, "");
  // "查看全部 128 个职位", "Show 12 more jobs"
  const uncounted = plain.replace(NUMBER, " ").replace(/\s+/gu, " ").replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, "").trim();
  return PATTERNS.filter(({ kind, pattern }) => pattern.test(bare) || (kind === "look" && [plain, uncounted].some((said) => pattern.test(said)))).map(({ kind }) => kind);
}
