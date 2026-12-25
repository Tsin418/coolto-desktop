/**
 * What stands around a button: the questions the page asks, and the things that have a "next" of
 * their own. Runs in the page; needs PLACES_SCRIPT.
 */
export const QUESTIONS_SCRIPT = `
  const FIELDS = 'input,textarea,select,[contenteditable="true"],[contenteditable=""],[role="textbox"],[role="searchbox"],' +
    '[role="combobox"],[role="listbox"],[role="radio"],[role="checkbox"],[role="switch"],[role="slider"],[role="spinbutton"],[aria-pressed]';
  const LOOKS_FOR = /搜索|搜职位|查找|关键[词字]|筛选|排序|每页|跳转|^\\s*(?:跳至|前往)|\\b(?:search|keywords?|filter|sort by|per page)\\b/i;
  const PERSONAL = /姓名|称呼|手机|电话|邮箱|身份|学校|学历|专业|毕业|简历|经历|介绍|说明|为什么|\\b(?:name|e-?mail|phone|mobile|resume|cv|school|university|degree|why|describe|cover)\\b/i;
  /** Elements of a page, of its web components and of its frames, as far as they can be read. */
  const deep = (root, selector) => {
    const found = [];
    const queue = [root];
    for (let at = queue.shift(); at && found.length < 500; at = queue.shift()) {
      found.push(...Array.from(at.querySelectorAll(selector)));
      for (const item of Array.from(at.querySelectorAll('*'))) {
        if (item.shadowRoot) queue.push(item.shadowRoot);
        if (item.tagName === 'IFRAME' && isShown(item)) {
          try { if (item.contentDocument && item.contentDocument.body) queue.push(item.contentDocument.body); } catch (e) { /* another site */ }
        }
      }
    }
    return found;
  };
  const askedIn = (el) => [el.placeholder, el.getAttribute('aria-label'), el.getAttribute('title'), ...Array.from(el.labels || []).map(textOf)].join(' ');
  const isUsable = (el) => {
    const box = el.getBoundingClientRect();
    if (!isShown(el) || box.width < 5 || box.height < 5 || styled(el).visibility === 'hidden') return false;
    let seen = 1;
    for (let at = el, depth = 0; at && depth < 5; at = above(at), depth += 1) seen *= styled(at).opacity === '0' ? 0 : 1;
    // A list lays a transparent input over the answer it shows.
    return seen > 0 || el.hasAttribute('aria-haspopup') || el.getAttribute('role') === 'combobox';
  };
  /** 'typed' and 'chosen' answer a question of the page; a search box does not. */
  const kindOf = (el, button) => {
    const type = el.tagName === 'INPUT' ? String(el.type || 'text').toLowerCase() : '';
    const role = String(el.getAttribute('role') || '');
    if (['hidden', 'submit', 'button', 'reset', 'image', 'search'].includes(type) || role === 'searchbox') return '';
    // The button that opens the file dialog is drawn by the page; the field itself is hidden.
    if (type === 'file') return above(el) && isShown(above(el)) ? 'typed' : '';
    const native = ['radio', 'checkbox'].includes(type);
    if (![el, ...(native ? Array.from(el.labels || []) : [])].some(isUsable)) return '';
    const apart = el.closest('[role="search"],header,nav,footer');
    if (apart && !apart.contains(button) && !(apart.closest('form') && apart.closest('form').contains(button))) return '';
    const isToggle = el.hasAttribute('aria-pressed');
    if (isToggle && !(above(el) && above(el).querySelectorAll('[aria-pressed]').length > 1)) return '';
    if (native || isToggle || el.tagName === 'SELECT' || ['range', 'color'].includes(type) || el.hasAttribute('readonly') ||
      (role && role !== 'textbox') || LOOKS_FOR.test(askedIn(el))) return 'chosen';
    return 'typed';
  };
  const questionsIn = (root, button) => deep(root, FIELDS).filter((el) => el !== button)
    .map((el) => ({ el, kind: kindOf(el, button) })).filter(({ kind }) => kind);
  /** The window over the page that the button belongs to, and whether it asks something itself. */
  const windowOf = (button) => {
    const popup = popupOf(button);
    return { popup, asks: popup ? questionsIn(popup, button) : [] };
  };
  const questionsAround = (button, isGone) => {
    const { popup, asks } = windowOf(button);
    const found = asks.length ? asks : questionsIn(button.ownerDocument.body, button);
    const typed = found.filter(({ kind }) => kind === 'typed');
    const isPersonal = typed.some(({ el }) => el.tagName !== 'INPUT' || el.type === 'file' || PERSONAL.test(askedIn(el)));
    const searches = found.some(({ el }) => LOOKS_FOR.test(askedIn(el))) || deep(button.ownerDocument.body, 'input').some((el) => el.type === 'search');
    return { typed: typed.length, chosen: found.length - typed.length, gone: isGone,
      turns: popup && !asks.length && isGuide(button, popup) ? 'guide' : turnsOf(button, { isPersonal, searches }) };
  };
`;

/** Lists, calendars, pictures and guides: what their "next" turns is not the page of a form. */
export const TURNS_SCRIPT = `
  const MANAGED = /^(?:编辑|修改|删除|移除|edit|delete|remove|replace|change)$/i;
  const PAPERS = /政策|协议|条款|声明|隐私|须知|说明|policy|terms|privacy|notice|agreement|statement|handbook/i;
  const FILES = /\\.(?:pdf|docx?|xlsx?|pptx?|png|jpe?g|zip|txt)(?:$|[?#])/i;
  const GUIDES = /(?:^|[-_\\s])(?:tour|introjs|driver|shepherd|joyride|guide|walkthrough|coachmarks?|novice|newbie)(?:$|[-_\\s])/i;
  const PICTURES = /(?:^|[-_\\s])(?:carousel|swiper|slick|splide|glide|embla|owl|gallery|lightbox)(?:$|[-_\\s])/i;
  const nameOfClass = (el) => classOf(el).replace(/([a-z])([A-Z])/g, '$1-$2');
  const isGuide = (button, popup) => {
    if (/投递|提交|发送|申请|\\b(?:submit|apply|send)\\b/i.test(textOf(popup))) return false;
    for (let at = button; !isTop(at); at = above(at)) if (GUIDES.test(nameOfClass(at)) && popup.contains(at)) return true;
    return false;
  };
  /** Above the days of a month. A button below them belongs to the form. */
  const isInCalendar = (button) => {
    for (let at = above(button), depth = 0; !isTop(at) && at.tagName !== 'FORM' && depth < 6; at = above(at), depth += 1) {
      const all = Array.from(at.querySelectorAll('*'));
      const days = all.filter((el) => !(el.children || []).length && /^\\d{1,2}$/.test(textOf(el)));
      if (new Set(days.map(textOf)).size >= 27) return all.indexOf(button) < all.indexOf(days[0]);
    }
    return false;
  };
  const isOfPictures = (button) => {
    let outer = null;
    for (let at = above(button), depth = 0; !isTop(at); at = above(at), depth += 1) {
      const large = depth < 3 && Array.from(at.querySelectorAll('img')).filter((el) => el.getBoundingClientRect().width >= 120).length > 1;
      if (PICTURES.test(nameOfClass(at)) || at.getAttribute('aria-roledescription') === 'carousel' || large && textOf(at).length < 60) outer = at;
    }
    // Some forms put each of their steps on a slide.
    return !!outer && !!outer.querySelector('img,picture,video') && !questionsIn(outer, button).length;
  };
  /** 'numbers': page numbers with a later one than the open page. */
  const pagesNear = (button) => {
    for (let at = button, depth = 0; !isTop(at) && depth < 5; at = above(at), depth += 1) {
      const near = [at, ...(depth < 2 ? [at.previousElementSibling, at.nextElementSibling] : [])].find((el) =>
        el && el.matches('[class*="pagination" i],[aria-label*="pagination" i]') && !/wizard|step/i.test(classOf(el)));
      if (!near) continue;
      const pages = Array.from(near.querySelectorAll('li,a,button,span')).filter((el) => /^\\d{1,4}$/.test(textOf(el)));
      const open = pages.find(isMarked);
      return open && pages.some((el) => Number(textOf(el)) > Number(textOf(open))) ? 'numbers' : 'pages';
    }
    return '';
  };
  const linkOf = (el) => {
    const link = [el, ...Array.from(el.querySelectorAll('a'))].find((item) => item.tagName === 'A' && /^(?!#(?![/!])|javascript:)./i.test(item.getAttribute('href') || ''));
    return link && !link.hasAttribute('download') && !FILES.test(link.getAttribute('href')) ? link.getAttribute('href') : '';
  };
  const partsOf = (el) => Array.from(el.querySelectorAll('*')).filter((item) => !(item.children || []).length && textOf(item)).length;
  /** What a box lists: 'jobs' with links and details, 'links', things to press ('cards'), else ''. */
  const listedIn = (box) => {
    const kids = Array.from(box.children || []).filter(isShown);
    const alike = kids.filter((el) => el.tagName === kids[1]?.tagName && classOf(el).split(' ')[0] === classOf(kids[1]).split(' ')[0]);
    if (alike.length < 2 || alike.length * 2 < kids.length || ['BUTTON', 'LABEL', 'OPTION'].includes(alike[0].tagName)) return '';
    const most = (test) => alike.filter(test).length * 2 >= alike.length;
    if (alike.some((el) => Array.from(el.querySelectorAll('input,textarea,select')).some((item) => !['checkbox', 'hidden'].includes(item.type)) ||
      Array.from(el.querySelectorAll('a,button,[role="button"]')).some((item) => MANAGED.test(textOf(item)))) ||
      most((el) => partsOf(el) < 2 && PAPERS.test(textOf(el)))) return '';
    const links = new Set(alike.map(linkOf).filter(Boolean));
    if (links.size >= 3 && links.size * 2 >= alike.length) return most((el) => partsOf(el) > 1 && textOf(el).length >= 8) ? 'jobs' : 'links';
    const isPressed = (el) => [el, ...Array.from(el.querySelectorAll('*')).slice(0, 8)].some((item) => item.tagName !== 'BUTTON' && styled(item).cursor === 'pointer');
    return !links.size && alike.every(isPressed) ? alike.length > 2 && most((el) => partsOf(el) > 1) ? 'cards' : 'options' : '';
  };
  /** Words of different parts do not grow together: "Manager" and "Stockholm" beside each other. */
  const spelled = (node) => typeof node === 'string' || node.nodeType === 3 ? String(node.nodeValue || node) :
    ['STYLE', 'SCRIPT'].includes(node.tagName) || !node.getClientRects || !isShown(node) ? '' : Array.from(node.childNodes).map(spelled).join(' ').replace(/\\s+/g, ' ').trim();
  /** What the entry of a list of jobs says, when this is a part of one. */
  const cardOf = (el) => {
    for (let at = el, depth = 0; !isTop(at) && !isTop(above(at)) && depth < 6; at = above(at), depth += 1) {
      if (at !== el && (at.tagName === 'BUTTON' || at.getAttribute('role') === 'button')) return '';
      if (['jobs', 'cards'].includes(listedIn(above(at)))) return spelled(at).slice(0, 300);
    }
    return '';
  };
  /** Beside the search and the filters of a list, and not among the questions of a form. */
  const amongFilters = (button) => {
    for (let at = above(button), depth = 0; !isTop(at) && depth < 5; at = above(at), depth += 1) {
      const asked = questionsIn(at, button);
      if (asked.some(({ kind }) => kind === 'typed')) return false;
      if (at.querySelector('input[type="search"],[role="searchbox"]') || asked.some(({ el }) => LOOKS_FOR.test(askedIn(el))) ||
        /(?:^|[-_\\s])(?:filters?|search|sort(?:er)?|conditions?|facets?)(?:$|[-_\\s])/i.test(nameOfClass(at))) return true;
    }
    return false;
  };
  /** The nearest list above the button, unless the page asks something in between. */
  const listAbove = (button) => {
    for (let at = button, depth = 0; !isTop(at) && depth < 6; at = above(at), depth += 1) {
      for (let near = at.previousElementSibling, count = 0; near && count < 8; near = near.previousElementSibling, count += 1) {
        if (!isShown(near)) continue;
        const inner = Array.from(near.querySelectorAll('*'));
        const asked = Math.max(-1, ...questionsIn(near, button).map(({ el }) => inner.indexOf(el)));
        // A list that can be ticked holds the last field itself.
        const list = [near, ...inner.slice(0, 600)].map((box) => ({ box, says: listedIn(box) })).filter(({ box, says }) =>
          says && (asked < 0 || inner.indexOf(box) > asked || box.contains(inner[asked]))).at(-1);
        if (list) return list.says;
        if (asked >= 0) return '';
      }
    }
    return '';
  };
  const ASKS = /[?？]|请选择|是否|满意|评分|打分|程度|\\b(?:choose|select|rate|how|are you|do you|would you|have you)\\b/i;
  /** Answers drawn as plain buttons, with their question. */
  const isAskedByButtons = (button) => {
    const isAsked = (box) => {
      const answers = Array.from(box.children || []).filter((el) => el !== button && el.tagName === 'BUTTON' && isShown(el) && textOf(el).length <= 30);
      const words = [box, box.previousElementSibling].map((el) => textOf(el)).join(' ');
      return answers.length > 1 && words.length < 200 && ASKS.test(words);
    };
    if (!isTop(above(button)) && isAsked(above(button))) return true;
    for (let at = button, depth = 0; !isTop(at) && depth < 5; at = above(at), depth += 1) {
      for (let near = at.previousElementSibling, count = 0; near && count < 8; near = near.previousElementSibling, count += 1) {
        if (near.matches('header,nav,footer')) continue;
        if ([near, ...Array.from(near.querySelectorAll('div,span,ul,section,p')).slice(0, 200)].some(isAsked)) return true;
      }
    }
    return false;
  };
  const turnsOf = (button, { isPersonal, searches }) => {
    if (isInCalendar(button)) return 'calendar';
    if (isOfPictures(button)) return 'pictures';
    const pages = pagesNear(button);
    const list = listAbove(button);
    if (pages === 'numbers' || list === 'jobs' && !isPersonal) return 'list';
    if (['jobs', 'links'].includes(list) || searches && (pages || list === 'cards')) return 'rows';
    // Cards without a link are answers to choose from, unless the page is a list to search in.
    return list || !pages && isAskedByButtons(button) ? 'options' : '';
  };
`;
