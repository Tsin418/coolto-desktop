/** The block of a form a field stands in: its title and, where blocks repeat, its number. Needs FIELD_LABEL_SCRIPT, runs in the page. */
export const FIELD_SECTION_SCRIPT = `
  const isHeading = (el) => el.tagName !== 'H1' && /^(?:H[2-6]|LEGEND|SUMMARY|CAPTION)$/.test(el.tagName) || el.tagName !== 'H1' && el.getAttribute('role') === 'heading' ||
    el.tagName !== 'H1' && /(?:^|[-_\\s])(?:title|heading|header)(?:$|[-_\\s])/i.test(String(el.className || ''));
  const asks = (box) => fieldsIn(box).slice(0, 2)
    .map((item) => labelText(fieldLabel(item)).replace(/\\d+/g, '')).join('|');
  /** The blocks beside this one that ask the same. One question alone counts only when no block of several says more. */
  const twinsOf = (at, isLone) => {
    const parent = at && up(at);
    const fits = (item) => isLone ? fieldsIn(item).length === 1 : fieldsIn(item).length > 1;
    // One answer of a question is no block of its own.
    if (!parent || !fits(at) || isLone && (at.tagName === 'LABEL' || !at.querySelector('label') ||
      ['radio', 'checkbox'].includes(fieldsIn(at)[0].type))) return [];
    const like = Array.from(parent.children || []).filter((item) => item.tagName === at.tagName &&
      String(item.className) === String(at.className) && fits(item));
    const mine = like.length > 1 ? asks(at) : '';
    const same = mine ? like.filter((item) => asks(item) === mine) : [];
    return same.length > 1 ? same : [];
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
  const titleBefore = (at) => {
    for (let near = at.previousElementSibling; near; near = near.previousElementSibling) {
      const text = labelText(near.innerText);
      if (text && text.length <= 60 && !fieldsIn(near).length && (isHeading(near) || isTitleLine(near))) return text;
    }
    return '';
  };
  /** Repeated blocks ask the same questions: the heading and the number of the block tell them apart. */
  const sectionOf = (el) => {
    let title = besideRows(el);
    let twins = [];
    let lone = [];
    let at = el;
    for (let depth = 0; at && at.tagName !== 'BODY' && depth < 14 && !title; at = up(at), depth += 1) {
      if (!twins.length && depth > 0) twins = twinsOf(at, false);
      if (!lone.length && depth > 0) lone = twinsOf(at, true);
      title = title || titleBefore(at) || (at === el ? '' : groupName(at));
    }
    // A heading inside the block ends the walk one step short of the block itself.
    const blocks = twins.length ? twins : !title ? [] : lone.length ? lone : twinsOf(at, true);
    const own = blocks.find((item) => inside(el, item));
    // "Applicant" and "Emergency contact" ask the same and are told apart by their titles.
    const heading = own && titleBefore(own);
    const same = heading ? blocks.filter((item) => titleBefore(item) === heading) : blocks;
    const index = same.length > 1 ? same.indexOf(own) + 1 : 0;
    return [title, index && !new RegExp('(?:^|\\\\D)' + index + '$').test(title) ? '#' + index : '']
      .filter(Boolean).join(' ').slice(0, 80);
  };
`;
