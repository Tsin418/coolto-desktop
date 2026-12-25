import { QUESTIONS_SCRIPT, TURNS_SCRIPT } from "./browser-around-script.js";

export const HEADING = "heading: ";
export const WINDOW = "window: ";
export const NEAR = "near: ";

const PLACES_SCRIPT = `
  const above = (el) => el.assignedSlot || el.parentElement || (el.getRootNode && el.getRootNode() || {}).host || null;
  const isTop = (el) => !el || ['BODY', 'HTML'].includes(el.tagName);
  const styled = (el) => el.ownerDocument.defaultView.getComputedStyle(el);
  const classOf = (el) => String(el.getAttribute('class') || '');
  const textOf = (el) => String(el && el.innerText || '').replace(/\\s+/g, ' ').trim();
  const linesOf = (text) => String(text || '').split('\\n').map((line) => line.trim()).filter(Boolean);
  const isShown = (el) => el.getClientRects().length > 0;
  const POPUPS = '[role="dialog"],[role="alertdialog"],dialog,[aria-modal="true"],[class*="modal" i],[class*="dialog" i],[class*="popover" i],' +
    '[class*="popup" i],[class*="drawer" i],[class*="tour" i],[class*="introjs" i],[class*="driver-" i],[class*="shepherd" i],[class*="joyride" i],[class*="guide" i]';
  const isOver = (el) => { for (let at = el; !isTop(at); at = above(at)) if (['fixed', 'absolute'].includes(styled(at).position)) return true; return false; };
  const isPopup = (el) => el.matches(POPUPS) && (el.matches('[role="dialog"],[role="alertdialog"],dialog,[aria-modal="true"]') || isOver(el));
  /** The outermost window over the page that holds this element. */
  const popupOf = (el) => { let found = null; for (let at = el; !isTop(at); at = above(at)) if (isPopup(at)) found = at; return found; };
  const frameOf = (doc) => { try { return doc.defaultView.frameElement || null; } catch (e) { return null; } };
  /** Lines of windows over the page that the button is not in: a guide counts its own steps. */
  const linesElsewhere = (root, holder) => new Set(Array.from(root.querySelectorAll(POPUPS))
    .filter((el) => isShown(el) && isPopup(el) && !el.contains(holder)).flatMap((el) => linesOf(el.innerText)));
  const placeOf = (button) => {
    if (popupOf(button)) return 'window';
    let top = button.getBoundingClientRect().top;
    let isStuck = false;
    for (let at = button; !isTop(at); at = above(at)) isStuck = isStuck || ['fixed', 'sticky'].includes(styled(at).position);
    let doc = button.ownerDocument;
    for (let frame = frameOf(doc); frame; doc = frame.ownerDocument, frame = frameOf(doc)) top += frame.getBoundingClientRect().top;
    const view = doc.defaultView;
    const part = isStuck ? top / view.innerHeight : (top + view.scrollY) / Math.max(doc.documentElement.scrollHeight, view.innerHeight);
    return part < 0.25 ? 'top' : part > 0.6 ? 'bottom' : 'middle';
  };
`;

/** The steps the page shows. "step 2/3 > Questions" stands on the second of three; the names are the ones that follow. */
const STEPS_SCRIPT = `
  const isMarked = (el) => [el, ...Array.from(el.querySelectorAll('*')).slice(0, 12)].some((item) =>
    ['step', 'page', 'true'].includes(item.getAttribute('aria-current') || '') ||
    /(?:^|[-_\\s])(?:active|current|cur|on|process|doing|selected)(?:$|[-_\\s])/i.test(classOf(item)));
  const hasLetters = (text) => /\\p{L}/u.test(text);
  /** Every part of a page of one step can be there at once; its list of parts then only scrolls. */
  const isOnThisPage = (item) => {
    const name = textOf(item).replace(/^[\d.、\s]+/, '');
    if (name && Array.from(item.ownerDocument.querySelectorAll('h2,h3,h4,legend')).some((head) =>
      isShown(head) && !item.parentElement.contains(head) && textOf(head).replace(/^[\d.、\s]+/, '') === name)) return true;
    const link = item.tagName === 'A' ? item : item.querySelector('a');
    const id = /^#([^/!].*)$/.exec(link && link.getAttribute('href') || '');
    const target = id && item.ownerDocument.getElementById(id[1]);
    return !!target && isShown(target);
  };
  const barOf = (items, at) => {
    if (at < 0 || items.length < 2) return '';
    const after = items.slice(at + 1).filter(isShown);
    if (after.some(isOnThisPage)) return '';
    const names = after.map((item) => textOf(item).replace(/[\\d>]+/g, ' ').replace(/\\s+/g, ' ').trim().slice(0, 24));
    const follow = items.some((item) => hasLetters(textOf(item))) ? names.filter(hasLetters) : names.map(() => '·');
    return 'step ' + (at + 1) + '/' + (at + 1 + follow.length) + follow.map((name) => ' > ' + name).join('');
  };
  const barsIn = (root) => {
    const bars = Array.from(root.querySelectorAll('[aria-current="step"]')).map((item) => {
      const at = item.closest('li') || item;
      const all = Array.from(at.parentElement ? at.parentElement.children : []).filter((other) => other.tagName === at.tagName);
      return isShown(at) ? barOf(all, all.indexOf(at)) : '';
    });
    for (const box of Array.from(root.querySelectorAll('[class*="step" i],[class*="wizard" i],[class*="progress" i],[id*="progress" i]')).slice(0, 60)) {
      const items = Array.from(box.children || []);
      // The parts of one step are of different kinds; the steps themselves are alike.
      const isStep = (item) => item.tagName === items[0].tagName &&
        (item.tagName === 'LI' || classOf(item).split(' ')[0] === classOf(items[0]).split(' ')[0]);
      if (items.length < 2 || items.length > 12 || !items.every(isStep) || !isShown(box) || box.querySelector('input,textarea,select')) continue;
      bars.push(barOf(items, items.map(isMarked).lastIndexOf(true)));
    }
    for (const bar of root.querySelectorAll('[role="progressbar"]')) {
      const [least, now, most] = ['aria-valuemin', 'aria-valuenow', 'aria-valuemax'].map((name) => Number(bar.getAttribute(name)));
      if (!isShown(bar) || bar.closest('[class*="upload" i]')) continue;
      // Steps are counted from one. A count from zero may be of answered questions.
      if (now > 0 && most > 1 && most <= 20) bars.push((least === 1 ? 'step ' : 'bar ') + now + '/' + most);
      bars.push(String(bar.getAttribute('aria-valuetext') || bar.getAttribute('aria-label') || '').slice(0, 60));
    }
    return bars.filter(Boolean);
  };
  const PAGES = /^(?:第\\s*\\d{1,2}\\s*[页頁]\\s*[/／,，、·|]?\\s*[共总總]\\s*\\d{1,2}\\s*[页頁]|page\\s*\\d{1,2}\\s*(?:of|\\/)\\s*\\d{1,2})$/i;
  const DOCUMENTS = 'iframe,canvas,embed,object,[class*="pdf" i],[class*="preview" i],[class*="viewer" i]';
  /** "第 1 页 / 共 4 页" above the questions counts the pages of the form. That of a document stands with the document. */
  const pagesOfForm = (button) => {
    const found = Array.from(button.ownerDocument.querySelectorAll('p,div,span,small,h4,h5')).filter((el) => !(el.children || []).length && PAGES.test(textOf(el)) && isShown(el));
    return found.length !== 1 ? [] : found.filter((el) => {
      let box = above(el);
      for (let depth = 0; box && depth < 3 && !box.contains(button); depth += 1) box = above(box);
      const order = box ? Array.from(box.querySelectorAll('*')) : [];
      return !!box && box.contains(button) && order.indexOf(el) < order.indexOf(button) && !el.closest('[class*="pagina" i],[class*="pager" i]') &&
        !box.querySelector(DOCUMENTS) && questionsIn(box, button).some(({ kind }) => kind === 'typed');
    }).map(textOf);
  };
  const stepsFor = (button, readBody) => {
    const { popup, asks } = windowOf(button);
    const found = [];
    const look = (root, holder, text) => {
      const elsewhere = linesElsewhere(root, holder);
      const isElsewhere = (el) => { const other = popupOf(el); return !!other && other !== root && !other.contains(holder); };
      found.push(...barsIn({ querySelectorAll: (selector) => Array.from(root.querySelectorAll(selector)).filter((el) => !isElsewhere(el)) }));
      for (const head of Array.from(root.querySelectorAll('h1,h2,h3')).slice(0, 12)) {
        if (isShown(head) && !isElsewhere(head)) found.push('${HEADING}' + textOf(head).slice(0, 60));
      }
      found.push(...linesOf(text).filter((line) => line.length > 1 && line.length <= 60 && (/步|step|page/i.test(line) || /^\\d{1,2}\\s*[/／]\\s*\\d{1,2}\\s+\\S/.test(line)) && !elsewhere.has(line)));
      return elsewhere;
    };
    if (popup && asks.length) look(popup, button, popup.innerText);
    else {
      const elsewhere = look(button.ownerDocument.body, button, readBody());
      found.push(...linesOf(wordsBeside(button)).filter((line) => line.length <= 40 && /page|页|頁/i.test(line) && !elsewhere.has(line)).map((line) => '${NEAR}' + line));
      found.push(...pagesOfForm(button).map((line) => '${NEAR}' + line));
      for (let frame = frameOf(button.ownerDocument); frame; frame = frameOf(frame.ownerDocument)) {
        look(frame.ownerDocument.body, frame, frame.ownerDocument.body.innerText);
      }
    }
    return [...new Set(found)].slice(0, 60);
  };
  const wordsBeside = (el) => {
    const texts = [];
    const frame = el.closest('[role="dialog"],[role="alertdialog"],dialog,[aria-modal="true"],[class*="modal" i],[class*="dialog" i]');
    if (frame) texts.push('${WINDOW}' + textOf(frame).slice(0, 100));
    const add = (node, limit) => {
      const text = String(node && node.innerText || '').trim();
      if (text && text.length <= limit) texts.push(text);
    };
    for (let at = el, depth = 0; at && depth < 5 && at.tagName !== 'BODY'; at = at.parentElement, depth += 1) {
      if (at !== el) add(at, 400);
      add(at.previousElementSibling, 300); add(at.nextElementSibling, 300);
    }
    return [...new Set(texts)].join('\\n').slice(0, 1500);
  };
`;

/**
 * \`around\`: what the page shows about its steps, asks, and says beside a button. Self-contained,
 * runs in the page. What cannot be read is left out, and the host then expects the worst.
 */
export const STEP_SCRIPT = `
  const around = (() => {
  ${PLACES_SCRIPT}
  ${QUESTIONS_SCRIPT}
  ${TURNS_SCRIPT}
  ${STEPS_SCRIPT}
  const safely = (read, otherwise) => { try { return read(); } catch (e) { return otherwise; } };
  return {
    steps: (button, readBody) => safely(() => stepsFor(button, readBody), []),
    beside: (button) => safely(() => wordsBeside(button), ''),
    questions: (button, isGone) => safely(() => questionsAround(button, isGone), null),
    place: (button) => safely(() => placeOf(button), ''),
    popupOf, amongFilters, cardOf, spelled,
    listsJobs: () => safely(() => Array.from(document.querySelectorAll('ul,ol,tbody,div,section')).slice(0, 1500).some((box) => listedIn(box) === 'jobs'), false),
  };
  })();
`;
