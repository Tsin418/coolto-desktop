/**
 * What makes an element the one that was judged: its kind and its words, those of the button or label around
 * it, and those of the control a label belongs to. Numbers may run, as in "resend (59)".
 */
export const SEEN_SCRIPT = `
  const seenOf = (el) => {
    const isPressed = (item) => ['BUTTON', 'A', 'LABEL'].includes(item.tagName) || item.getAttribute('role') === 'button';
    const all = [el, ...Array.from(el.labels || [])];
    for (let at = el.parentElement, depth = 0; at && depth < 8; at = at.parentElement, depth += 1) if (isPressed(at)) all.push(at);
    for (const item of [...all]) if (item.tagName === 'LABEL' && item.control) all.push(item.control);
    return Array.from(new Set(all)).map((item) => {
      const typed = item.tagName === 'TEXTAREA' || item.tagName === 'INPUT' && !['button', 'submit', 'reset', 'image'].includes(item.type);
      return [item.tagName, item.type || '', item.getAttribute('role') || '', item.getAttribute('aria-label') || '', item.getAttribute('title') || '',
        typed ? '' : item.value || '', item.tagName === 'A' ? item.href : '', typed ? '' : String(item.innerText || '').slice(0, 300)].join('|');
    }).join('||').normalize('NFKC').replace(/\\d+/g, '#').replace(/\\s+/g, ' ');
  };
  /** The name of a field without counters and marks. */
  const nameKey = (text) => String(text || '').normalize('NFKC').toLowerCase().replace(/必填|选填|required|optional/g, '').replace(/[^\\p{L}]+/gu, '');
`;
