/** Answers a page draws itself: Yes/No buttons, and cards or tags with no input behind them. Part of FIELD_FACTS_SCRIPT. */
export const DRAWN_ANSWER_SCRIPT = `
  /** Yes/No and toggle buttons answer a question, like radio buttons without the role. */
  const isAnswerButton = (el) => (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') &&
    (el.hasAttribute('aria-pressed') && !!labelText(el.innerText) || /^(?:yes|no|是|否|有|无)$/i.test(labelText(el.innerText)));
  /** What a group of answer buttons asks; the legend stands inside its group. */
  const askedBy = (box) => {
    const legend = box.tagName === 'FIELDSET' && box.querySelector('legend');
    return legend && labelText(legend.innerText) || captionOf(box);
  };
  /** A row with one of these does something when pressed; none of it is an answer. */
  const isCommand = (text) => /^(?:删除|移除|清空|清除|重置|撤回|撤销|编辑|修改|重命名|重新上传|取消|返回|关闭|上一步|下一步|开通|购买|支付|付款|充值|下载|预览)(?:$|[这此该全]|简历|附件|文件|会员|投递|申请)/.test(text) ||
    /^(?:delete|remove|clear|reset|withdraw|edit|rename|replace|cancel|back|close|previous|next|download|preview|buy|pay|upgrade)(?:$| (?:this|it|all|now|file|resume|application)\\b)/i.test(text);
  /** "确定删除吗" and "ready to submit?" ask before something is done. "是否提交过" asks about the past. */
  const asksToAct = (question) => /(?:确定|确认|是否)(?:要|现在|立即|马上|直接)*(?:删除|移除|清空|放弃|取消|退出|离开|撤回|覆盖|提交|投递|发送)(?!过|了)(?<!是否(?:提交|投递|发送)(?=的))|(?:现在|立即|马上)(?:提交|投递|发送)/.test(question) ||
    /\\bare you sure\\b|\\bready to (?:submit|send|apply)\\b|\\bwant to (?:delete|remove|discard|withdraw)\\b|\\b(?:submit|send|apply) now\\b/i.test(question);
  const cardKind = (el) => String(el.getAttribute('class') || '').split(/\\s+/)[0];
  /** Whole words of the class: "stage" and "checkout" name something else. */
  const isAnswerKind = (kind) => kind.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().split(/[^a-z0-9]+/)
    .some((part) => /^(?:radio(?:box|button)?|check(?:box|able)?|options?|chips?|tags?|choices?)$/.test(part));
  const alikeOf = (el) => up(el) ? Array.from(up(el).children).filter((item) => item.tagName === el.tagName && cardKind(item) === cardKind(el)) : [];
  /** Names a plain element by what stands around it. In a row of commands, prompts or tags a neighbour is not its name. */
  const plainName = (el) => {
    const text = labelText(el.innerText);
    const row = alikeOf(el).filter((item) => !isFloating(item)).map((item) => labelText(item.innerText)).filter(Boolean);
    if (row.length > 1 && row.some(isCommand)) return text;
    if (row.length > 1 && row.every(isPrompt)) return [captionOf(up(el)), text].filter(Boolean).join(' ');
    const around = row.length > 1 && isAnswerKind(cardKind(el)) && captionOf(up(el)) || textAround(el);
    // What is pressed itself is no name for the one beside it.
    return text && !isPrompt(text) && alikeOf(el).some((item) => item !== el && styleOf(item).cursor === 'pointer' && labelText(item.innerText) === around) ? captionOf(up(el)) || text : around;
  };
  /** A card or tag drawn as an answer, one of a row of alike ones, with no input behind it. */
  const isAnswerCard = (el) => {
    if (!['DIV', 'SPAN', 'LI'].includes(el.tagName) || !isAnswerKind(cardKind(el)) || el.getAttribute('role') || !up(el) || isFloating(up(el)) || labelText(el.innerText).length > 20 ||
      el.querySelector('input,textarea,select,button,a,[class*="close" i],[class*="remove" i],[class*="delete" i]')) return false;
    const alike = alikeOf(el);
    return alike.length > 1 && alike.length <= 12 && styleOf(el).cursor === 'pointer' &&
      !alike.map((item) => labelText(item.innerText)).some((text) => isCommand(text) || isPrompt(text));
  };
  const answersIn = (box) => Array.from(box.querySelectorAll('button,[role="button"],div,span,li'))
    .filter((item) => isAnswerButton(item) || isAnswerCard(item));
  const answerGroup = (el) => {
    let box = isAnswerButton(el) || isAnswerCard(el) ? up(el) : null;
    for (let depth = 0; box && depth < 3; depth += 1, box = up(box)) {
      if ((up(box) || box).querySelector('[contenteditable="true"]')) return null;
      if (answersIn(box).length > 1) return askedBy(box) && !asksToAct(askedBy(box)) ? box : null;
    }
    return null;
  };
  const isPicked = (el) => el.getAttribute('aria-pressed') === 'true' ||
    /(?:^|[-_\\s])(?<!(?:not|non|un)[-_])(?:active|selected|checked|pressed|current)(?:$|[-_\\s])/i.test(String(el.className || ''));
`;
