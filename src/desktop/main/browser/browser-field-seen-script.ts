/**
 * Whether a person could see and use a field. A form can hold fields that nobody sees, and what is
 * written there goes to the site without the user knowing. Needs FIELD_FACTS_SCRIPT, runs in the page.
 */
export const FIELD_SEEN_SCRIPT = `
  const isTransparent = (el) => {
    let seen = 1;
    for (let at = el; at; at = up(at)) {
      // A step that is just fading in is not hidden.
      if (at.getAnimations && at.getAnimations().some((item) => item.playState === 'running' &&
        item.effect && item.effect.getComputedTiming().endTime < 5000)) return false;
      const own = parseFloat(styleOf(at).opacity);
      seen *= Number.isNaN(own) ? 1 : own;
      if (seen < 0.05) return true;
    }
    return false;
  };
  const isTypedIn = (el) => el.tagName === 'TEXTAREA' || el.isContentEditable ||
    el.tagName === 'INPUT' && ['text', 'search', 'tel', 'url', 'email', 'number'].includes(String(el.type || 'text').toLowerCase());
  const isUnseen = (el) => {
    if (!isTypedIn(el)) return false;
    // Lists often lay a transparent input over the answer they show; the answer itself is seen.
    if (isChooser(el)) return isTransparent(el) && (isTransparent(up(el)) || !visibleTrigger(el));
    const box = el.getBoundingClientRect();
    return box.width < 5 || box.height < 5 || isTransparent(el) || isBesidePage(el, box) || isCutOff(el, box);
  };
  /** In a box that is a few pixels high, or before the start of one, where nothing can scroll to it. */
  const isCutOff = (el, box) => {
    for (let at = up(el), depth = 0; at && depth < 8 && !['BODY', 'HTML'].includes(at.tagName); at = up(at), depth += 1) {
      const style = styleOf(at);
      if (/auto|scroll/.test((style.overflowX || '') + (style.overflowY || ''))) return false;
      if (!/hidden|clip/.test((style.overflowX || '') + (style.overflowY || ''))) continue;
      const around = at.getBoundingClientRect();
      if (around.width < 5 || around.height < 5 || box.right + (at.scrollLeft || 0) <= around.left ||
        box.bottom + (at.scrollTop || 0) <= around.top) return true;
    }
    return false;
  };
  /** Further right than the page can be scrolled to, and not in a panel that scrolls or slides. */
  const isBesidePage = (el, box) => {
    const view = el.ownerDocument.defaultView;
    if (!(box.left >= view.innerWidth * 2)) return false;
    for (let at = up(el); at && !['BODY', 'HTML'].includes(at.tagName); at = up(at)) {
      if (at.scrollWidth > at.clientWidth + 1 && styleOf(at).overflowX !== 'visible') return false;
    }
    return true;
  };
  /** The frames around a page of the same site, up to the page itself. */
  const areFramesSeen = (view) => {
    for (let at = view; at;) {
      let frame = null;
      try { frame = at.frameElement; } catch (e) { frame = null; }
      if (!frame) return true;
      const box = frame.getBoundingClientRect();
      if (box.width < 24 || box.height < 12 || !isSeen(frame) || isTransparent(frame) || isBesidePage(frame, box)) return false;
      at = frame.ownerDocument.defaultView;
    }
    return true;
  };
`;
