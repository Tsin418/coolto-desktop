/**
 * Who a career page says it belongs to: the line of its recruiting system, its own headline, or the
 * footer it signs. The recruiting system and the job site are never the employer.
 */
import { isEmployerName } from "./employer-words.js";
import { isPageButton, headingKind, isRoleName, ZH_PLACES } from "./posting-vocabulary.js";

/** Software that career pages run on, and sites that show the jobs of others. */
export const NOT_THE_EMPLOYER = /greenhouse|\blever\b|workday|ashby|smartrecruiters|bamboohr|workable|teamtailor|personio|recruitee|icims|jobvite|taleo|successfactors|breezy|moka|北森|beisen|飞书|feishu|linkedin|indeed|glassdoor|monster|ziprecruiter|stepstone|totaljobs|直聘|智联|前程无忧|51job|猎聘|拉勾|脉脉|58同城|实习僧|应届生|牛客|招聘网|人才网|人才市场|求职|\bjobs?\b|talent ?(?:pool|hub|network)|recruit/iu;
const SYSTEM = "(?:北森|moka|飞书招聘|大易|greenhouse|lever|workday|ashby)";
/** "北辰科技 · 北森招聘提供技术支持", "云舟网络 | Powered by Moka". */
const BESIDE_SYSTEM = new RegExp(`^(.{2,30}?)\\s*(?:[·•|｜]|\\s[-–—]\\s)\\s*(?:由\\s*)?(?:powered by\\s+)?${SYSTEM}.{0,20}$`, "iu");
const HEADLINE = /^(.{2,20}?)\s*(?:(?:20)?\d{2}\s*[届年]?)?(?:(?:校园|社会|实习生|官方)招聘(?:官网|官方网站|网站|主页)?|招聘官(?:方)?网(?:站)?|诚聘英才)$/u;
const JOIN = /^(?:加入|join )\s*(.{2,20})$/iu;
const CAREERS = /^(?:careers at (.{2,30})|(.{2,30}?) careers)$/iu;
const SIGNED = /©|版权所有|\bcopyright\b|\(c\)\s*20\d{2}/iu;
const NOBODY = /^(?:.*(?:某|我们|公司官网|团队)|(?:our|the|us|team|all|open|view|see|search)\b.*|社会|校园|实习生?|招聘|人才|官方|首页|关于.*|加入.*)$/iu;

export function signedEmployer(lines: readonly string[]): string | undefined {
  const beside = lines.flatMap((line) => BESIDE_SYSTEM.exec(line)?.[1] ?? []);
  const headline = lines.flatMap((line) => line.split(/\s+[-–—|｜]\s+/u)).flatMap((part) => {
    const plain = /^(.{2,16})招聘$/u.exec(part);
    const found = HEADLINE.exec(part) ?? (plain && isEmployerName(plain[1]!) ? plain : undefined) ?? JOIN.exec(part) ?? CAREERS.exec(part);
    return found ? found[1] ?? found[2] ?? [] : [];
  });
  for (const tier of [beside, headline]) {
    const names = tier.map((name) => name.trim()).filter(isEmployer);
    if (names.length) return agreed(names);
  }
  // A footer may be signed by whoever runs the site; the page has to speak of that name elsewhere too.
  const footer = lines.flatMap((line) => SIGNED.test(line) ? [signerOf(line)] : []).filter(isEmployer)
    .filter((name) => lines.some((line) => !SIGNED.test(line) && line.includes(coreOf(name))));
  return footer.length ? agreed(footer) : undefined;
}

function signerOf(line: string): string {
  return line.replace(/©|版权所有|copyright|\(c\)|all rights reserved\.?|隐私(?:政策|条款)|用户协议|[京沪粤浙苏鲁川]ICP.*$/giu, " ")
    .replace(/(?:19|20)\d{2}(?:\s*[-–]\s*(?:19|20)?\d{2})?/u, " ").trim().split(/[|｜·]|\s{2,}/u)[0]!.replace(/^[\s,，.]+|[\s,，]+$/gu, "").trim();
}

/** "北京北辰科技有限公司" is spoken of as "北辰科技". */
function coreOf(name: string): string {
  return name.replace(/(?:股份)?有限(?:责任)?公司$|,? (?:Inc|Ltd|LLC|Limited|GmbH)\.?$/iu, "")
    .replace(/^(?:北京|上海|天津|重庆|深圳|广州|杭州|南京|苏州|成都|武汉)市?(?=.{3,})/u, "");
}

function agreed(names: readonly string[]): string | undefined {
  const shortest = [...names].sort((left, right) => left.length - right.length)[0]!;
  return names.every((name) => name.includes(coreOf(shortest))) ? shortest : undefined;
}

function isEmployer(name: string): boolean {
  return name.length >= 2 && name.length <= 40 && /\p{L}/u.test(name) && !NOT_THE_EMPLOYER.test(name) && !NOBODY.test(name)
    && !isRoleName(name) && !headingKind(name) && !isPageButton(name) && ZH_PLACES.exec(name)?.[0] !== name && !/[。！？!?：:]/u.test(name);
}
