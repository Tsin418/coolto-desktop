/** What a radio button or checkbox answers, and which others answer the same. Part of FIELD_LABEL_SCRIPT. */
export const CHOICE_QUESTION_SCRIPT = `
  const isChoice = (el) => (el.tagName === 'INPUT' && ['checkbox', 'radio'].includes(el.type)) ||
    el.getAttribute('role') === 'radio';
  /** The other answers of the same question; components often leave out the shared name. */
  const matesOf = (el) => {
    const kind = (item) => item.type || item.getAttribute('role');
    if (el.name) return (item) => item !== el && item.name === el.name;
    let box = up(el);
    for (let depth = 0; box && depth < 6; depth += 1, box = up(box)) {
      const same = Array.from(box.querySelectorAll('input,[role="radio"]')).filter((item) =>
        item !== el && !inside(item, el) && !inside(el, item));
      if (same.length > 0) {
        const fits = same.every((item) => isChoice(item) &&
          (kind(item) === kind(el) || item.querySelector && item.querySelector('input')));
        return fits && !otherFields(box, el, (item) => same.includes(item))
          ? (item) => same.includes(item) : () => false;
      }
    }
    return () => false;
  };
  /** The drawn box around a native one often says what is ticked, and the native one nothing. */
  const drawnBox = (el) => el.tagName === 'INPUT' && isChoice(el) && el.parentElement
    ? el.parentElement.closest('[role="checkbox"],[role="radio"],[role="switch"]') : null;
  const drawnName = (el) => { const box = drawnBox(el); return box ? labelText(box.getAttribute('aria-label')) || namedBy(box) : ''; };
  /** Some forms caption a group of choices with a label or a line instead of a legend. */
  const headingOf = (set) => {
    const first = set.children[0];
    return first && /^(?:LABEL|H[1-6]|P|DIV|SPAN)$/.test(first.tagName) && !first.control &&
      !first.querySelector('input,textarea,select,[role="radio"],[role="checkbox"]') &&
      set.querySelectorAll('input[type="radio"],input[type="checkbox"]').length > 1 ? first : null;
  };
  const hasAny = (box, test) => Array.from(box.querySelectorAll('input,[role="radio"]')).some(test);
  /** A fieldset can hold a whole part of a form. Its caption is then not what one choice in it asks. */
  const holdsMore = (set, own) => fieldsIn(set).some((item) => !own(item) && (isChoice(item) ? item.type === 'radio'
    : !/other|specify|其他|其它|注明/i.test(fieldLabel(item) + ' ' + (item.getAttribute('placeholder') || ''))));
  /** What stands right above a choice inside its fieldset, apart from the caption of the fieldset itself. */
  const nearCaption = (el) => {
    const set = isChoice(el) && el.closest('fieldset');
    if (!set) return null;
    const mate = matesOf(el);
    const own = (item) => mate(item) || item === el;
    const top = set.querySelector('legend') || headingOf(set);
    let box = up(el);
    while (box && box !== set && !hasAny(box, mate)) box = up(box);
    const fits = (named) => !!named && named.node !== top && inside(named.node, set) && (!named.bare || !!el.closest('label')) &&
      !(named.node.control && isChoice(named.node.control));
    return [captionNode(el, own), box && box !== set ? captionNode(box, own) : null].find(fits) || null;
  };
  /** A radio or checkbox has two names: its own answer and the question above the group. */
  const choiceParts = (el) => {
    if (!isChoice(el)) return {};
    const mate = matesOf(el);
    const own = (item) => mate(item) || item === el;
    let option = '';
    let box = up(el);
    for (let depth = 0; box && depth < 5 && !hasAny(box, mate); depth += 1, box = up(box)) {
      option = option || labelText(box.innerText);
    }
    const set = el.closest('fieldset');
    const group = el.closest('[role="radiogroup"]');
    const groupName = group && (labelText(group.getAttribute('aria-label')) || namedBy(group));
    const more = !!set && holdsMore(set, own);
    if (more && groupName && group !== set && inside(group, set)) return { option, question: groupName, node: group };
    const near = more ? nearCaption(el) : null;
    if (near) return { option, question: near.text, node: near.node };
    const legend = set && (set.querySelector('legend') || (more ? null : headingOf(set)));
    if (legend && labelText(legend.innerText)) return { option, question: labelText(legend.innerText), node: legend };
    if (groupName) return { option, question: groupName, node: group };
    if (!box || !hasAny(box, mate)) {
      return { option: '', question: el.type === 'checkbox' ? '' : textsAround(el, mate, '')[0] || '' };
    }
    const named = captionNode(box, own) || captionNode(el, own);
    if (named && !named.bare) return { option, question: named.text, node: named.node };
    const options = labelText(box.innerText);
    return { option, question: textsAround(box, mate, options)[0] || options.slice(0, 120) };
  };
  const choiceQuestion = (el) => choiceParts(el).question || '';
`;
