/** What a page marks as a button, one way or another. */
export const PAGE_BUTTONS = 'button,input[type="submit"],input[type="button"],[role="button"],a[class*="btn" i],a[class*="button" i]';

/**
 * Buttons that a page draws from plain elements, as `<div>下一步</div>`: nothing but their words and the hand
 * over them shows what they are. `drawnButtons(doc, isWanted)` returns those whose words are wanted.
 */
export const DRAWN_BUTTONS_SCRIPT = `
  const drawnButtons = (doc, isWanted) => {
    const said = (text) => String(text || '').replace(/\\s+/g, ' ').trim();
    const isPointed = (el) => !!el && el.tagName !== 'BODY' && doc.defaultView.getComputedStyle(el).cursor === 'pointer';
    const found = new Set();
    for (const el of doc.querySelectorAll('div,span,li,td,p,a')) {
      const own = Array.from(el.childNodes).map((node) => typeof node === 'string' ? node : node.nodeType === 3 ? node.nodeValue : '').map(said).find(Boolean);
      if (!own || own.length > 40 || !isWanted(own) || !isPointed(el) || el.closest(${JSON.stringify(PAGE_BUTTONS)})) continue;
      let button = el;
      while (isPointed(button.parentElement) && said(button.parentElement.innerText) === own) button = button.parentElement;
      found.add(button);
    }
    return [...found];
  };
`;
