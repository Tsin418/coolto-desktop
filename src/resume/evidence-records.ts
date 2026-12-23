/**
 * Tells sentences from the pieces of one entry: a reference, patent, certificate, award or
 * exhibition is a line whose parts end with full stops without being sentences.
 */
const YEAR = /(?:19|20)\d{2}/u;
const CITATIONS = [
  /\bdoi\s*:|doi\.org\/|\barXiv\b|\bISBN\b|\bISSN\b|\bet al\b/iu,
  // GB/T 7714: 城市道路研究[J].
  /\[(?:[JMCDPRSNZA]|EB|DB|CP)(?:\/(?:OL|CD|DK|MT))?\]/u,
  // Smith, J., & Doe, A. (2020).
  /\p{Lu}\.\s*\((?:19|20)\d{2}[a-z]?\)\./u,
  // Hale M, Osei K. or Hale, M., Osei, K.
  /^(?:\p{Lu}[\p{L}'’-]+,? (?:\p{Lu}\.?[ -]?){1,3}(?:[,;.]|&| and)\s*){2,}/u,
  // 14, 2301 (2023)
  /\b\d+\s*,\s*\d+\s*\((?:19|20)\d{2}\)/u,
];
/** 41(6): 1123–1137 */
const VOLUME_AND_PAGES =
  /\d\s*(?:\(\s*[\d–-]+\s*\))?\s*[,:，：]\s*(?:pp?\.\s*)?[A-Z]?\d+\s*[–-]\s*[A-Z]?\d+(?=\s*(?:[.。;；,，(（)）]|$|https?:|doi))/u;

export function isCitation(line: string): boolean {
  return CITATIONS.some((pattern) => pattern.test(line)) ||
    (YEAR.test(line) && VOLUME_AND_PAGES.test(line));
}

const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\p{Ll}*\\.?";
/** "Granted 2021", "Issued by …", "Credential ID …", "In Proceedings of …" describe what stands before them. */
const ENGLISH_DETAIL = new RegExp(
  "^[“\"'(]?(?:" +
  `(?:Granted|Issued|Filed|Published|Accepted|Awarded|Presented|Exhibited|Shown|Certified|Curated|Valid|Expires|Expired)\\s+(?:by|in|at|on|from|until|for|${MONTH}|\\d)(?!\\d* \\p{Ll})` +
  "|(?:Patent|Application|Credential|Certificate|Licen[cs]e|Registration|Serial)\\s+(?:No|ID|Number)\\b" +
  "|(?:In:?\\s+)?(?:the\\s+)?(?:\\d{4}\\s+)?(?:Proceedings|Proc|Transactions|Trans|Journal|Annals|Advances in|Lecture Notes)\\b" +
  "|(?:Vol|Pages?|pp|Under review|In press|Forthcoming|Impact factor|(?:First|Co-?first|Corresponding|Co-?)\\s?author)\\b" +
  ")", "u");
const CHINESE_DETAIL = new RegExp(
  "^(?:专利(?:申请)?号|申请号|公开号|公告号|授权(?:公告)?(?:号|日)|申请日|(?:执业)?证书?(?:编号|号)|编号|登记号|注册号|刊号" +
  "|有效期|(?:发证|颁发|授予|主办|承办|获奖|展览|发表|出版)(?:机关|机构|单位|方|日期|时间|地点|等级)|策展人|出版社" +
  "|(?:时间|日期|地点|作者|期刊)\\s*[:：]|影响因子|第[一二三四五六七八九\\d]+(?:作者|发明人|完成人)|(?:共同)?(?:通讯|第一)作者" +
  "|已?被?\\s*(?:SCI|SSCI|EI|CSSCI|CSCD|ISTP|北大核心|中文核心))", "u");
const CHINESE_DATE =
  /^[\s\d年月日.\-–—/、，,至到今（）()]*\d[\s\d年月日.\-–—/、，,至到今（）()]*(?:取得|获得|颁发|授予|通过|获评|发表|出版|授权|展出|举办|有效)?[。.]?$/u;
/** 测绘学报，2021。 成都，2021 年 7 月。 */
const CHINESE_SOURCE = /^[^。]{2,24}[，,]\s*(?:19|20)\d{2}\s*年?(?:第?\s*\d+\s*[期卷]|\s*\d{1,2}\s*月)?[。.]?$/u;
/** 某省教育厅。 */
const CHINESE_ISSUER =
  /^\p{Script=Han}{2,20}(?:[厅局部处]|[团党]委|委员会|[工商学协]会|联合会|大学|学院|研究院|基金会|出版社|集团|公司|银行|医院|报社|政府|画廊|[美艺]术馆|博物馆)[。.]?$/u;
/** 张三，李四。 */
const CHINESE_NAMES = /^\p{Script=Han}{2,3}(?:[，,、；;]\s*\p{Script=Han}{2,3})+[。.]$/u;
const VERB =
  /^[“"'(]?(?:\p{Lu}\p{Ll}+ed|Led|Built|Rebuilt|Wrote|Ran|Cut|Grew|Drove|Won|Held|Taught|Sold|Set|Made|Kept|Took|Gave|Began|Spoke|Brought|Oversaw|Found|Met|Put|Sent|Spent|Became|Rose|Fell|Dealt)\s/u;

/** 宁波市技术能手。某市总工会。2022 年 5 月: short names around a bare date, whoever the issuer is. */
export function isDatedRecord(line: string): boolean {
  const parts = line.split("。").map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 4) return false;
  const detail = (part: string): boolean => CHINESE_DATE.test(part) || CHINESE_DETAIL.test(part);
  const names = parts.filter((part) => !detail(part));
  return names.length > 0 && names.length < parts.length &&
    (detail(parts[0]!) || detail(parts.at(-1)!)) &&
    names.every((name) => /^[^\d，,；;]{2,24}$/u.test(name));
}

/** True for text that says something by itself, so that it may become a bullet of its own. */
export function standsAlone(text: string): boolean {
  if (/\p{Script=Han}/u.test(text)) {
    return ![CHINESE_DETAIL, CHINESE_DATE, CHINESE_SOURCE, CHINESE_ISSUER, CHINESE_NAMES].some((detail) => detail.test(text));
  }
  if (ENGLISH_DETAIL.test(text)) return false;
  const words = text.match(/(?<![\p{L}\p{N}.])\p{Ll}[\p{L}'’-]*/gu)?.length ?? 0;
  return words >= 2 || (VERB.test(text) && (words > 0 || /\d/u.test(text)));
}
