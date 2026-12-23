/** One piece of text as pdf.js reports it, with its place on the page. */
export interface TextRun {
  str: string;
  hasEOL: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

const SAME_LINE = 1.5;
/** Space wider than this many letter heights is a tab or the gap between two cells. */
const WORD_SPACE = 1.1;
const LETTER_GAP = 0.15;
/** A wrapped line stands at most this many letter heights below the line it continues. */
const WRAPPED_LINE_HEIGHT = 2.5;

/**
 * Word writes a line as one run for each script: "负责", " ", "6", " ", "个城市". Joined again, a
 * run is a whole line or cell, so columns are judged by lines and "138-0000" keeps its hyphen.
 */
export function joinRuns(runs: readonly TextRun[]): TextRun[] {
  const joined: TextRun[] = [];
  let spaced = false;
  for (const run of runs) {
    if (!run.str.trim()) {
      const last = joined.at(-1);
      if (last && onLine(last, run)) {
        spaced = true;
        last.hasEOL ||= run.hasEOL;
      }
      continue;
    }
    const last = joined.at(-1);
    const gap = last ? run.x - (last.x + last.width) : 0;
    const size = Math.max(run.height, last?.height ?? 0);
    if (last && !last.hasEOL && size > 0 && onLine(last, run) && gap >= -size * LETTER_GAP && gap <= size * WORD_SPACE) {
      last.str += (spaced || gap > size * LETTER_GAP ? " " : "") + run.str;
      Object.assign(last, { width: run.x + run.width - last.x, height: size, hasEOL: run.hasEOL });
    } else {
      joined.push({ ...run });
    }
    spaced = false;
  }
  return wholePeriods(joined.map((run) => ({ ...run, str: readable(run.str) })).filter((run) => run.str));
}

const YEAR = String.raw`(?:19|20)\d{2}`;
/** A period that breaks off: "2019 年 7 月-2021 年" before its month, "2021.03 –" before its end. */
const OPEN_YEAR = new RegExp(`^${YEAR}.{0,16}[-–—~～至到] *${YEAR} *年$`, "u");
const OPEN_END = new RegExp(`^(?:[a-z]{3,9}\\.? *)?${YEAR}[\\d ./年月]{0,8}[-–—~～至到]$`, "iu");
const MONTH = /^\d{1,2} *月$/u;
const END = new RegExp(`^(?:至今|今|present|now|(?:[a-z]{3,9}\\.? *)?${YEAR}[\\d ./年月]{0,8})$`, "iu");

function yearOf(date: string): number { return Number(new RegExp(YEAR, "u").exec(date)?.[0] ?? Infinity); }

/** A narrow cell wraps its dates. The rest stands right below, at the same left edge. */
function wholePeriods(runs: readonly TextRun[]): TextRun[] {
  const rests = new Set<TextRun>();
  const falling = [...runs].sort((left, right) => right.y - left.y);
  const places = new Map(falling.map((run, index) => [run, index]));
  for (const run of runs) {
    const rest = OPEN_YEAR.test(run.str) ? MONTH : OPEN_END.test(run.str) ? END : undefined;
    if (!rest) continue;
    let below: TextRun | undefined;
    for (let at = places.get(run)! + 1; at < falling.length; at += 1) {
      const other = falling[at]!;
      if (run.y - other.y > run.height * WRAPPED_LINE_HEIGHT) break;
      if (Math.abs(other.x - run.x) > SAME_LINE || other.y >= run.y - SAME_LINE) continue;
      below = other;
      break;
    }
    if (!below || !rest.test(below.str)) continue;
    // An earlier date is the start of the next job, not the end of this one.
    if (yearOf(below.str) < yearOf(run.str)) continue;
    run.str += ` ${below.str}`;
    rests.add(below);
  }
  return runs.filter((run) => !rests.has(run));
}

function onLine(left: TextRun, right: TextRun): boolean { return Math.abs(left.y - right.y) <= SAME_LINE; }

/** Letters that only stand for the shape of a character, not for the character itself. */
const RADICALS = new Map(Array.from(
  "⺁厂⺟母⺠民⺫罒⺼肉⻁虎⻄西⻅见⻆角⻉贝⻋车⻓长⻔门⻘青⻙韦⻚页⻛风⻜飞⻝食⻢马⻣骨⻤鬼⻥鱼⻦鸟⻧卤⻨麦⻩黄⻬齐⻮齿⻰龙⻳龟".matchAll(/(.)(.)/gu),
  ([, radical, letter]) => [radical!, letter!]));

/** Some fonts name a letter by its radical ("⼈" for "人") and draw icons and bullets as private letters. */
function readable(value: string): string {
  return value
    .replace(/[\u2f00-\u2fd5]/gu, (letter) => letter.normalize("NFKC"))
    .replace(/[\u2e80-\u2eff]/gu, (letter) => RADICALS.get(letter) ?? letter)
    // Symbol fonts keep their bullets here; every other private letter is an icon.
    .replace(/[\uf020-\uf0ff]/gu, "•").replace(/\p{Co}/gu, " ")
    .replace(/[ \u00a0]+/gu, " ").trim()
    // A heading or a name set wide: "工 作 经 历".
    .replace(/^\p{Script=Han}(?: \p{Script=Han}){1,7}$/u, (wide) => wide.replaceAll(" ", ""));
}
