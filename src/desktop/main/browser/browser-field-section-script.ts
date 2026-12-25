/** The block of a form a field stands in: its title and, where blocks repeat, its number. Needs FIELD_LABEL_SCRIPT, runs in the page. */
export const FIELD_SECTION_SCRIPT = `
  const isHeading = (el) => el.tagName !== 'H1' && /^(?:H[2-6]|LEGEND|SUMMARY|CAPTION)$/.test(el.tagName) || el.tagName !== 'H1' && el.getAttribute('role') === 'heading' ||
    el.tagName !== 'H1' && /(?:^|[-_\\s])(?:title|heading|header)(?:$|[-_\\s])/i.test(String(el.className || ''));
  const asks = (box) => fieldsIn(box).slice(0, 2)
    .map((item) => labelText(fieldLabel(item)).replace(/\\d+/g, '')).join('|');
  /** A repeated block of one question: counted only when no block of several says more. */
  const loneAt = (at) => {
    const parent = at && up(at);
    // One answer of a question is no block of its own.
    if (!parent || at.tagName === 'LABEL' || fieldsIn(at).length !== 1 || !at.querySelector('label') ||
      ['radio', 'checkbox'].includes(fieldsIn(at)[0].type)) return 0;
    const same = Array.from(parent.children || []).filter((item) => item.tagName === at.tagName &&
      String(item.className) === String(at.className) && fieldsIn(item).length === 1 && asks(item) === asks(at));
    return same.length > 1 ? same.indexOf(at) + 1 : 0;
  };
  const isField = (el) => !!el.matches && el.matches(FIELDS) && !isDecoy(el);
  const holdsField = (el) => isField(el) || fieldsIn(el).length > 0;
  /** Whether the words name the field that follows them. */
  const namesNext = (line) => {
    for (let next = line.nextElementSibling, count = 0; next && count < 4; next = next.nextElementSibling, count += 1) {
      const field = isField(next) ? next : fieldsIn(next)[0];
      if (!field) continue;
      const named = labelNode(field) || (nameNode(field) || {}).node;
      return !!named && (inside(named, line) || inside(line, named));
    }
    return false;
  };
  /** Many pages title a block with a line of its own and no heading. Above the form stands the page. */
  const isTitleLine = (line) => {
    const text = labelText(line.innerText);
    if (!/^(?:DIV|P|LI|TR|DT|CENTER|SECTION|STRONG|B)$/.test(line.tagName) || text.length < 2 || text.length > 40 || !hasWords(text) ||
      /[。.!！;；,，]$|必填|选填|required|optional|^(?:请|用于|如|若|建议|提示|注[:：]|仅|例如|示例|格式|please\\b|this\\b|if\\b|we\\b|you\\b|used\\b|note\\b|e\\.g)/i.test(text) || isRemark(line) || line.querySelector('a,button,[role="button"]')) return false;
    // The heads of several columns stand in one row as well.
    if (Array.from(line.children || []).filter((item) => labelText(item.innerText)).length > 1) return false;
    const above = up(line);
    const before = Array.from(above && above.children || []);
    return (!!line.closest('form') || before.slice(0, before.indexOf(line)).some(holdsField)) && !namesNext(line);
  };
  /** A cell at the side of a table that stands beside several rows. */
  const besideRows = (el) => {
    const cell = el.closest('td,th');
    const own = labelNode(el) || (nameNode(el) || {}).node;
    for (let row = cell && up(cell), rows = 1; row && row.tagName === 'TR' && rows < 20; row = row.previousElementSibling, rows += 1) {
      const side = Array.from(row.children).find((item) => Number(item.getAttribute('rowspan')) > Math.max(1, rows - 1) &&
        !fieldsIn(item).length && !(own && inside(own, item)) && hasWords(labelText(item.innerText)));
      if (side) return labelText(side.innerText).slice(0, 60);
    }
    return '';
  };
  /** The name a group of fields has for a screen reader. */
  const groupName = (box) => /^(?:group|region|tabpanel|form)$/.test(box.getAttribute('role') || '') || /^(?:FIELDSET|SECTION|FORM)$/.test(box.tagName)
    ? (namedBy(box) || labelText(box.getAttribute('aria-label'))).slice(0, 60) : '';
  /** Repeated blocks ask the same questions: the heading and the number of the block tell them apart. */
  const sectionOf = (el) => {
    let title = besideRows(el);
    let index = 0;
    let lone = 0;
    let at = el;
    for (let depth = 0; at && at.tagName !== 'BODY' && depth < 14 && !title; at = up(at), depth += 1) {
      const parent = up(at);
      if (!index && parent && depth > 0 && fieldsIn(at).length > 1) {
        const twins = Array.from(parent.children || []).filter((item) => item.tagName === at.tagName &&
          String(item.className) === String(at.className) && fieldsIn(item).length > 1);
        const mine = twins.length > 1 ? asks(at) : '';
        const same = mine ? twins.filter((item) => asks(item) === mine) : [];
        if (same.length > 1) index = same.indexOf(at) + 1;
      }
      lone = lone || (depth > 0 ? loneAt(at) : 0);
      for (let near = at.previousElementSibling; near && !title; near = near.previousElementSibling) {
        const text = labelText(near.innerText);
        if (text && text.length <= 60 && !fieldsIn(near).length && (isHeading(near) || isTitleLine(near))) title = text;
      }
      title = title || (at === el ? '' : groupName(at));
    }
    // A heading inside the block ends the walk one step short of the block itself.
    index = index || (title ? lone || loneAt(at) : 0);
    return [title, index && !new RegExp('(?:^|\\\\D)' + index + '$').test(title) ? '#' + index : '']
      .filter(Boolean).join(' ').slice(0, 80);
  };
`;
