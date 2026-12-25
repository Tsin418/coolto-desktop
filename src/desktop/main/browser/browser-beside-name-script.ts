/** Names that do not stand before their field: after it, or at the head of its column. Part of FIELD_LABEL_SCRIPT. */
export const BESIDE_NAME_SCRIPT = `
  const isUnit = (text) => /^[年月日号]$/.test(text);
  /** "[ ] 年 [ ] 月", and a row that begins with a box: there the words after a box name it. */
  const wordsAfter = (el) => {
    for (let at = el, depth = 0; up(at) && depth < 3; at = up(at), depth += 1) {
      const parts = Array.from(up(at).childNodes || []).flatMap((node) => {
        const isText = typeof node === 'string' || node.nodeType === 3;
        const text = labelText(isText ? (typeof node === 'string' ? node : node.nodeValue) : node.nodeType === 8 ? '' : node.innerText);
        const holds = !isText && node.nodeType !== 8 && (node.matches(FIELDS) || fieldsIn(node).length > 0);
        return holds ? [{ node }] : hasWords(text) ? [{ text }] : [];
      });
      if (parts.length < 2) continue;
      const after = (parts[parts.findIndex(({ node }) => node === at) + 1] || {}).text || '';
      const inTurn = parts.length > 3 && parts.length % 2 === 0 && parts.every(({ node }, place) => !!node === (place % 2 === 0));
      return isUnit(after) || inTurn ? after : '';
    }
    return '';
  };
  /** The head of the column, for a box in a row that has no words of its own. */
  const headOf = (el) => {
    const cell = el.closest && el.closest('td');
    const row = cell && up(cell);
    const cells = row ? Array.from(row.children) : [];
    if (cells.length < 2 || cells.some((item) => hasWords(labelText(item.innerText)) && !(fieldsIn(item).length && item !== cell))) return '';
    const table = cell.closest('table');
    const top = table && Array.from(table.querySelectorAll('thead tr')).at(-1);
    let head = row.previousElementSibling;
    while (head && fieldsIn(head).length) head = head.previousElementSibling;
    head = head || top;
    const heads = head && !fieldsIn(head).length ? Array.from(head.children) : [];
    return heads.length === cells.length ? labelText(heads[cells.indexOf(cell)].innerText) : '';
  };
`;
