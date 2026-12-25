/** The characters of notices from Hong Kong and Taiwan that the phrases below are written in. */
const PAIRS = "試试為为調调約约請请時时間间週周點点後后於于經经過过筆笔測测評评錄录進进順顺遲迟變变線线視视頻频話话電电現现場场會会議议結结參参應应職职確确認认兩两號号鐘钟禮礼傳传發发標标準准舉举訂订張张達达聯联繫系簡简歷历動动臨临麗丽";
const MAP = new Map(Array.from({ length: PAIRS.length / 2 }, (_, index) => [PAIRS[index * 2]!, PAIRS[index * 2 + 1]!]));

/** One character for one, so every position stays where it was. */
export function simplified(value: string): string {
  return value.replace(/[^\x00-\x7f]/gu, (character) => MAP.get(character) ?? character);
}
