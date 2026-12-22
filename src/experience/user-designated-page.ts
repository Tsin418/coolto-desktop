const PAGE_WORD = /网页|页面|网站|网址|链接|标签页|主页|博客|作品集|这篇文章|浏览器里|\b(?:web\s?page|page|site|website|tab|url|link|article|post|blog|portfolio)\b/iu;
const KEEP_WORD = /沉淀|保存|存(?:到|进|入|下|一下|档)|写(?:到|进|入)|加(?:到|进|入)|放(?:到|进|入)|添加|补充|导入|录入|收录|整理|归档|记录|记(?:到|进|下)|同步|更新|提取|\b(?:save|add|import|record|store|capture|include|put|write|extract|update|ingest|log)\b/iu;
const MATERIAL_WORD = /经历|经验|材料|项目|实习|作品|成果|\b(?:experiences?|materials?|projects?|work|background)\b/iu;
const URL_TEXT = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/[a-z0-9\-._~:/?#[\]@!$&'()*+,;=%]*)?/giu;

/**
 * Only a page the user hands over may skip approval: their own message names the page (its
 * address, or "this page") and asks to keep it as experience material. The page's text and the
 * model's reading of it do not count, so a page cannot ask for itself to be saved.
 */
export function userDesignatedPageAsMaterial(
  userText: string | undefined,
  pageUrl: string,
): boolean {
  const text = userText?.normalize("NFKC") ?? "";
  if (!KEEP_WORD.test(text) || !MATERIAL_WORD.test(text)) return false;
  const addresses = [...text.matchAll(URL_TEXT)].map((match) => match[0]);
  if (addresses.length) return addresses.some((address) => coversPage(address, pageUrl));
  return PAGE_WORD.test(text);
}

/** The address is the open page or a parent of it on the same host. */
function coversPage(address: string, pageUrl: string): boolean {
  try {
    const named = new URL(/^https?:\/\//iu.test(address) ? address : `https://${address}`);
    const page = new URL(pageUrl);
    if (host(named) !== host(page)) return false;
    const parent = named.pathname.replace(/[/.,;:!?)]+$/u, "");
    return page.pathname === parent || page.pathname.startsWith(`${parent}/`);
  } catch {
    return false;
  }
}

function host(url: URL): string {
  return url.host.toLowerCase().replace(/^www\./u, "");
}
