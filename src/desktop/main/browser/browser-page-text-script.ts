/**
 * Page script: the text of the page with its lines. `innerText` of a copy that is not on the page
 * is `textContent`: without help, "<h1>Title</h1><p>Company</p>" comes out as one word. Works on a
 * copy and changes nothing the user sees.
 */
const BLOCKS = "address,article,aside,blockquote,dd,div,dl,dt,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6," +
  "header,hr,li,main,nav,ol,p,pre,section,summary,table,tr,ul";

export const PAGE_TEXT_FUNCTION = `(() => {
  if (!document.body) return '';
  const copy = document.body.cloneNode(true);
  const shown = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const copied = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  while (shown.nextNode() && copied.nextNode()) {
    const text = copied.currentNode;
    if (!/[\\r\\n]/.test(text.data) || !text.data.trim()) continue;
    const parent = shown.currentNode.parentElement;
    // Line breaks of the source are only line breaks where the page shows them as such.
    if (!parent || !/^(?:pre|break-spaces)/.test(getComputedStyle(parent).whiteSpace)) text.data = text.data.replace(/\\s+/g, ' ');
  }
  copy.querySelectorAll('script,style,noscript,template,svg').forEach((n) => n.remove());
  copy.querySelectorAll('br').forEach((n) => n.replaceWith('\\n'));
  copy.querySelectorAll('li').forEach((n) => n.prepend('- '));
  copy.querySelectorAll('td,th').forEach((n) => n.after('\\t'));
  copy.querySelectorAll('${BLOCKS}').forEach((n) => { n.before('\\n'); n.after('\\n'); });
  // Neighbours such as "<span>Berlin</span><span>Full-time</span>" are kept apart by the layout.
  copy.querySelectorAll('span + span, a + a, em + em, i + i, button + button').forEach((n) => {
    if (n.previousSibling && n.previousSibling.nodeType === 1 && (n.parentElement.textContent || '').length <= 100) n.before(' ');
  });
  return (copy.textContent || '').replace(/[\\t\\f\\r\\v\\u00a0 ]+/g, ' ').replace(/ *\\n[ \\n]*/g, '\\n')
    .replace(/(^|\\n)- *\\n(?:- *\\n)*/g, '$1- ').replace(/(^|\\n)- (?=[-•·●*]|\\d{1,2}[.、)])/g, '$1').trim();
})()`;
