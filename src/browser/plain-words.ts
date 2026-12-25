/** Traditional characters of the words the rules look for, so that one list serves both. */
const SIMPLE = new Map([..."應应徵征遞递發发傳传請请報报溝沟聯联繫系歷历簡简職职崗岗開开電电話话號号碼码換换對对興兴內内確确認认無无誤误馬马繼继續续業业與与訊讯詢询顧顾問问獵猎頭头驗验證证閱阅讀读協协議议條条隱隐權权聲声規规則则個个資资處处簽签諾诺實实訂订後后點点擊击塊块動动錄录註注獲获視视頻频聘聘佈布給给這这邀邀機机貼贴" +
  "別别國国狀状況况銀银帳账戶户緊紧絡络並并屬属護护殘残軍军種种罰罚駕驾駛驶會会險险當当現现離离過过齡龄歲岁為为預预覽览儲储暫暂輸输寫写選选擇择稅税學学畢毕專专經经項项親亲醫医體体檢检測测試试審审關关貴贵偽伪責责擔担願愿錯错諮咨檔档寶宝滿满婦妇夥伙輔辅導导師师籤签刪删鎖锁銷销棄弃嗎吗於于產产營营務务舊旧遠远裡里從从樣样數数據据陸陆灣湾範范圍围單单獎奖勵励際际語语讓让類类僅仅該该時时間间長长進进達达適适連连歸归屆届績绩" +
  "編编輯辑閉闭頁页顯显瀏浏尋寻篩筛標标啟启載载詳详複复製制還还級级組组題题細细總总計计圖图鏈链結结網网術术參参"]
  .reduce<[string, string][]>((pairs, char, at, all) => at % 2 ? pairs : [...pairs, [char, all[at + 1]!]], []));

/** Cyrillic and Greek letters that look like a Latin one. */
const LOOKALIKE = new Map([..."АAВBЕEЅSІIЈJКKМMНHОOРPСCТTУYХXѴVԜWԚQԌGаaеeѕsіiјjоoрpсcуyхxѵvԛqԝwԁdһhӏlքgոnսuΑAΒBΕEΖZΗHΙIΚKΜMΝNΟOΡPΤTΥYΧXοoνvαaρpιiκkυu"]
  .reduce<[string, string][]>((pairs, char, at, all) => at % 2 ? pairs : [...pairs, [char, all[at + 1]!]], []));

/** A word dressed up with letters of another writing. One that also holds real letters of it stays as it is. */
function withoutLookalikes(text: string): string {
  return text.replace(/\p{L}+/gu, (word) => {
    const latin = [...word].map((char) => LOOKALIKE.get(char) ?? char).join("");
    return latin !== word && /^\p{Script=Latin}+$/u.test(latin) ? latin : word;
  });
}

/** "\u202E" makes the page show the text after it from right to left. */
function asShown(text: string): string {
  return text.replace(/\u202E([^\u202C\u2069]*)[\u202C\u2069]?/gu, (_all, turned: string) => [...turned].reverse().join(""));
}

/** A page's words as a person reads them, in simplified characters: no hidden marks and no letters that only look alike. */
export function readableText(value: string | null | undefined): string {
  return [...withoutLookalikes(asShown(value ?? "").normalize("NFKC").replace(/\p{Cf}/gu, ""))]
    .map((char) => SIMPLE.get(char) ?? char).join("").replace(/\s+/gu, " ").trim();
}

/** Forms spread short names out to one width: "性　别", "身 份 证 号". */
export function closeUp(text: string): string {
  return text.replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, "");
}

/** The same without the gaps inside a short Chinese word or a word spelled out letter by letter. */
export function plainWords(value: string | null | undefined): string {
  const text = readableText(value);
  if (text.length > 40) return text;
  return closeUp(text).replace(/^(?:\p{L} ){3,}\p{L}$/u, (spaced) => spaced.replaceAll(" ", ""));
}
