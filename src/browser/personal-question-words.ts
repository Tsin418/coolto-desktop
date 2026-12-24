/**
 * More words for what only the user enters: money, health, other people, and personal questions of
 * forms in other languages. Read after `plainWords`, so traditional characters are simplified.
 */
const MONEY = [
  "银行(?:卡|账|帐)(?:号|户)", "(?:储蓄|信用|工资|借记|银行|医保|社保)卡[^，。；]{0,10}(?:号|账(?!单|务|期)|帐(?!单))", "开户(?:行|银行|名|支行|网点)",
  "(?:支付宝|微信支付|网银)[^，。；]{0,4}(?:账|帐|登录|号)", "\\bbank account\\b", "\\b(?:routing|iban|sort code|swift code)\\b",
  "^(?:credit|debit|bank) card(?: (?:info\\w*|details))?$", "\\bcard (?:number|no\\b)", "\\bcv[vc]\\b", "口座番号",
];
const IDENTITY = [
  "户口(?:本|簿)", "(?:户口|户籍)(?:所在地|性质|类型|类别|地址|$)", "政治面貌", "社会保险号", "(?:社保|医保)(?:账|帐)?号", "(?:身份|证件)[^，。；]{0,4}后[四六]位",
  "^(?:录入|采集|上传)?(?:指纹|人脸|虹膜|掌纹)(?:信息|采集|照片|图像)?$", "健康(?:状况|情况)", "身体状况", "病史", "过敏史", "(?:有无|是否|有没有|曾|患)[^，。；;？?]{0,8}(?:疾病|病史|怀孕)", "体检(?:结果|报告|情况)", "失信(?:被执行|人员|记录)|个人征信",
  "\\bhealth (?:condition|status|history)", "\\bmedical (?:condition|history)", "\\bpolitical affiliation",
];
/** "是否有贷款行业经验" asks about work. */
const WHETHER = "(?:有无|是否|有没有|存在|曾)(?!.{0,6}(?:处理|代理|负责|参与|从事|了解|熟悉|做过))";
const NOT_WORK = "(?!.{0,8}(?:经验|行业|业务|产品|背景|项目|经历|知识|案件))";
const PRIVATE_LIFE = [
  "血型(?!分析|检测|试剂|鉴定)", "过敏情况|药物过敏", "长期(?:用药|服药)", "手术史", "\\bblood type\\b", "\\ballerg(?:y|ies)\\b", "\\bpregnan",
  "子女(?:数量|人数|个数|情况|年龄|姓名|状况)|(?:有无|是否有|有没有|几个)(?:子女|孩子)", "\\bnumber of children\\b|\\bhave (?:any )?children\\b", "生育(?:计划|打算|情况|状况)|(?:计划|打算|准备)(?:要孩子|生育|怀孕)|\\bplan(?:ning)? to have (?:a baby|children)\\b",
  `${WHETHER}[^，。；;？?]{0,10}(?:贷款|负债|债务|欠款|仲裁|诉讼|官司|法律纠纷|劳动纠纷|劳动争议)${NOT_WORK}`, "个人(?:负债|债务)", "\\b(?:outstanding|personal) (?:loans?|debts?)\\b|\\bbankruptcy\\b",
];
const KIN = "(?:父亲|母亲|父母|爸爸|妈妈|配偶|爱人|丈夫|妻子|家属|家长|亲属|监护人|子女|兄弟姐妹|家庭(?:主要)?成员)";
const REACHED_BY = "(?:电话|手机|联系方式|联络方式|邮箱|微信|号码)";
const OTHER_PEOPLE = [
  "紧急(?:联络|联系|电话)", `${KIN}的?(?:(?!是否)[^，。；]){0,4}(?:姓名|名字|单位|职业|职务|职位|住址|地址|生日|年龄|学历|情况|信息|${REACHED_BY})`, "家庭(?:成员|情况|状况)",
  `(?:证明人|推荐人|介绍人|内推人|担保人|主管|领导|上级|同事|导师)的?(?:(?!是否)[^，。；]){0,4}${REACHED_BY}`,
  `(?:人事|\\bhr|雇主|负责人)的?[^，。；]{0,6}${REACHED_BY}`,
  "\\bemergency (?:contact|phone|number)", "\\bnext of kin\\b", "\\bmaiden name\\b",
  "\\b(?:reference|referee|referrer|recommender|supervisor|manager|spouse|partner|parent|father|mother|guardian|relative|colleague)(?:'?s'?)?" +
    "(?: (?!company)\\w+)? (?:phone|mobile|cell|tel(?:ephone)?|e ?mail|contact (?:number|details|info\\w*))\\b",
  "\\b(?:father|mother|spouse|husband|wife|parents?|guardian)(?:'?s'?)? (?:full |first |last )?(?:name|occupation|employer)\\b",
  "緊急連絡先|紧急连络先",
];
const ELSEWHERE = [
  // Japanese and Korean
  "生年月日", "マイナンバー", "配偶者", "扶养", "パスワード", "暗证番号", "本籍", "障がい|障害者", "(?:前职|现在|现职)の?(?:年収|给与|月収)", "^年齢$|^年龄$",
  "생년월일", "성별", "주민등록번호", "국적", "장애", "보훈", "병역", "비밀번호", "종교", "(?:현재|직전) ?연봉", "비상 ?연락처",
  // German, French, Spanish, Portuguese, Italian, Dutch
  "geburts(?:datum|tag|ort)", "geschlecht", "staatsangehörigkeit", "familienstand", "schwerbehinder", "konfession", "passwort", "aktuelles gehalt",
  "date de naissance", "^sexe$", "nationalité", "(?:état civil|situation familiale)", "handicap", "numéro de sécurité sociale", "mot de passe", "salaire actuel",
  "fecha de nacimiento", "^sexo$", "género", "nacionalidad", "estado civil", "discapacidad", "contraseña", "salario actual", "^(?:dni|cpf)$",
  "data de nascimento", "gênero", "nacionalidade", "deficiência", "^senha$", "salário atual",
  "data di nascita", "^sesso$", "cittadinanza", "nazionalità", "stato civile", "codice fiscale", "geboortedatum", "geslacht", "nationaliteit", "^bsn$",
];
const ASKED = new RegExp([...MONEY, ...IDENTITY, ...PRIVATE_LIFE, ...OTHER_PEOPLE, ...ELSEWHERE].join("|"), "iu");

/** `words`: the name of a field, already made readable. */
export function asksMorePersonal(words: string): boolean {
  return ASKED.test(words);
}

const BLOCK_OF_KIN = /紧急(?:联络|联系)|家庭(?:主要)?(?:成员|情况|状况|关系)|社会关系(?!网络|型|学)|家属(?:信息|情况)|\bemergency contacts?\b|\bnext of kin\b|\bfamily (?:members?|information)\b/iu;
const BLOCK_OF_REFEREES = /^(?:证明人|推荐人|担保人)(?:信息)?[ #\d]*$|^(?:professional |your )?(?:references?|referees?)[ #\d]*$/iu;
const REACHES = /电话|手机|邮箱|微信|联系方式|联络方式|\b(?:phone|mobile|tel|e ?mail|contact)\b/iu;

/** A field called "姓名" under the heading "紧急联系人" asks for somebody else. `heading` and `name` are readable. */
export function asksAboutOthers(heading: string, name: string): boolean {
  return heading.length <= 60 && (BLOCK_OF_KIN.test(heading) || BLOCK_OF_REFEREES.test(heading) && REACHES.test(name));
}

const BLOCK_OF_ID = /^(?:身份)?证件(?:信息|资料)?[ #\d]*$|^(?:identity|identification|id) (?:documents?|details|information)$/iu;
const PART_OF_ID = /号码|编号|有效期|签发|发证|类型|\b(?:number|no|type|expir\w*|issued?)\b/iu;

/** "请输入号码" under the heading "证件信息" is the number of the card. */
export function asksAboutId(heading: string, name: string): boolean {
  return BLOCK_OF_ID.test(heading) && PART_OF_ID.test(name);
}

/** Answers that only one personal question has; two of a kind tell it although the question is not written. */
const TELLING_ANSWERS = [
  /^(?:汉|回|满|藏|壮|苗|彝|侗|瑶|白|傣|黎|畲|土家|蒙古|朝鲜|布依|哈尼|维吾尔|哈萨克)族$/u, /^(?:未婚|已婚|离异|离婚|丧偶|已婚[已未]育|single|married|divorced|widowed)$/iu,
  /^(?:中共)?(?:预备)?党员$|^(?:共青)?团员$|^群众$|^民主党派$|^无党派/u, /^\d{2} ?(?:[-–~至到] ?\d{2} ?)?(?:周?岁|years? old)(?:以上|以下|及以上)?$/iu,
];
export function answersTellPersonal(choices: readonly string[]): boolean {
  return TELLING_ANSWERS.some((kind) => choices.filter((choice) => kind.test(choice)).length > 1);
}

const FEMALE = /^(?:female|woman|女|女性|女士|femme|weiblich|mujer|mulher|donna|vrouw|小姐|m(?:r?s|iss)\.?|여|여성|여자)$/iu;
const MALE = /^(?:male|man|男|男性|男士|homme|männlich|hombre|homem|uomo|先生|mr\.?|남|남성|남자)$/iu;

/** One of these alone, or both among the answers, is the question of the gender. */
export const isMale = (text: string): boolean => MALE.test(text);
export const isFemale = (text: string): boolean => FEMALE.test(text);
