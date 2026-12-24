/** Traditional characters of the words postings share, so that "職責" is read like "职责". Texts themselves are never changed. */
const PAIRS = "職职責责內内條条資资優优項项詳详細细負负崗岗業业務务應应經经歷历驗验學学專专練练語语術术開开發发設设計计師师員员總总監监銷销營营運运編编輯辑顧顾問问實实習习護护醫医會会採采購购財财訊讯網网頁页時时間间點点區区無无須须備备關关於于團团隊队紹绍簡简聯联繫系絡络獎奖遞递檢检類类別别場场執执導导師师徵征單单稱称後后請请閉闭過过錄录產产車车機机電电氣气構构築筑圖图書书倉仓儲储貨货範范圍围聘聘們们據据數数處处協协調调標标準准達达錯错風风險险銀银證证";
const SIMPLIFIED = new Map<string, string>();
for (let at = 0; at < PAIRS.length; at += 2) SIMPLIFIED.set(PAIRS[at]!, PAIRS[at + 1]!);
const TRADITIONAL = new RegExp(`[${[...SIMPLIFIED.keys()].join("")}]`, "gu");

export function simplified(text: string): string {
  return text.replace(TRADITIONAL, (character) => SIMPLIFIED.get(character)!);
}
