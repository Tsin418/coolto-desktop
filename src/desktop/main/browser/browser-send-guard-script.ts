import { ADDRESS_RULES } from "../../../browser/acting-address.js";
import { SUBMIT_TEXT_PATTERN } from "./browser-send-words.js";

const KEY = "__coolto_send_guard";
/** The review the app itself draws over the page: a click there is not a click on the page. */
const OWN_OVERLAY = "[id^=\"__coolto_review\"],[data-coolto-review-badge]";
/** What the user pressed a moment ago is still theirs, also when the assistant writes at the same time. */
export const USERS_MS = 800;

/** `write`: a value was put into a field. `click`: something was pressed that may turn the page of a form. */
export type SendGuardMode = "write" | "click";

/**
 * Stops a page from handing in its form on its own, for example once the last question is answered.
 * It stays until the user touches the page: what the user sends is never held up.
 */
export function buildArmScript(mode: SendGuardMode): string {
  return `(() => {
  const KEY = ${JSON.stringify(KEY)};
  const SENDS = new RegExp(${JSON.stringify(SUBMIT_TEXT_PATTERN.source)}, 'iu');
  const SENDS_TOO = /申請|投遞|應徵|應聘|發送|傳送|遞交/;
  const SEARCHES = /search|filter|query|搜索|搜尋|筛选|篩選|查找|查询/i;
  const RULES = ${JSON.stringify(Object.fromEntries(Object.entries(ADDRESS_RULES).map(([name, rule]) => [name, rule.source])))};
  const rule = (name, text) => new RegExp(RULES[name], 'iu').test(text);
  const state = window[KEY] || (window[KEY] = { armed: false, mode: '', stopped: false, typing: false, userAt: -1e9 });
  state.armed = true;
  state.mode = ${JSON.stringify(mode)};
  const attr = (el, name) => String(el && el.getAttribute(name) || '');
  const says = (el) => {
    const text = [el.innerText, el.value, attr(el, 'aria-label'), el.title].join(' ');
    return SENDS.test(text) || SENDS_TOO.test(text);
  };
  const acts = (address, doc) => {
    if (!address) return false;
    try {
      const url = new URL(address, doc.baseURI);
      const plain = (text) => text.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
      const path = plain(url.pathname);
      const query = plain(url.search);
      if (rule('andSends', path + query)) return true;
      if (rule('onlyKeeps', path)) return false;
      return rule('acts', url.pathname) || rule('actionQuery', url.search) || rule('posts', path) || rule('postsLast', path) || rule('ends', path) || rule('postsQuery', query);
    } catch (e) { return false; }
  };
  /** A whole page sent back to its own server only to fill the next list. */
  const isPostback = (form) => {
    const event = form.querySelector('[name="__EVENTTARGET"]');
    return !!event && !!event.value && !/submit|apply|send|toudi/i.test(event.value);
  };
  const stops = (form, by) => {
    if (!state.armed || performance.now() - state.userAt < ${USERS_MS} || attr(form, 'method').toLowerCase() === 'dialog') return false;
    const doc = form.ownerDocument;
    const address = attr(by, 'formaction') || attr(form, 'action');
    if (acts(address, doc)) return true;
    const buttons = Array.from(form.querySelectorAll('button,input[type="submit"],input[type="image"],[role="button"]'));
    const sends = by ? says(by) : buttons.some(says);
    if (state.mode === 'click' || sends) return sends;
    if (isPostback(form)) return false;
    const target = attr(form, 'target');
    if (target && Array.from(doc.querySelectorAll('iframe')).some((frame) => frame.name === target)) return false;
    const gets = (attr(form, 'method') || 'get').toLowerCase() === 'get';
    return !gets || !address && !SEARCHES.test([attr(form, 'role'), attr(form, 'class'), form.id, form.innerText,
      ...Array.from(form.querySelectorAll('input')).map((item) => item.type + ' ' + item.placeholder)].join(' '));
  };
  const onSubmit = (event) => {
    const form = event.target;
    if (!form || form.tagName !== 'FORM' || !stops(form, event.submitter)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    state.stopped = true;
  };
  const onUser = (event) => {
    if (!event.isTrusted || state.typing) return;
    if ((event.composedPath ? event.composedPath() : []).some((el) => el.matches && el.matches(${JSON.stringify(OWN_OVERLAY)}))) return;
    state.armed = false;
    state.userAt = performance.now();
  };
  const guard = (view) => {
    try {
      if (!view[KEY + '_on']) {
        view[KEY + '_on'] = true;
        view.addEventListener('submit', onSubmit, true);
        for (const name of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) view.addEventListener(name, onUser, true);
        const proto = view.HTMLFormElement.prototype;
        const submit = proto.submit;
        proto.submit = function () {
          if (stops(this, null)) { state.stopped = true; return undefined; }
          return submit.call(this);
        };
      }
      const sockets = view.WebSocket && view.WebSocket.prototype;
      if (sockets && !sockets[KEY]) {
        const send = sockets.send;
        sockets[KEY] = true;
        sockets.send = function (data) {
          if (state.armed && performance.now() - state.userAt >= ${USERS_MS} && typeof data === 'string' && rule('socketSends', data.slice(0, 4000))) {
            state.stopped = true;
            return undefined;
          }
          return send.call(this, data);
        };
      }
      // A form inside a web component tells only the component.
      const inner = (root) => Array.from(root.querySelectorAll('*')).forEach((el) => {
        if (!el.shadowRoot) return;
        if (!el.shadowRoot[KEY]) { el.shadowRoot[KEY] = true; el.shadowRoot.addEventListener('submit', onSubmit, true); }
        inner(el.shadowRoot);
      });
      inner(view.document);
      Array.from(view.document.querySelectorAll('iframe')).forEach((frame) => { if (frame.contentDocument) guard(frame.contentWindow); });
    } catch (e) { /* another site's frame */ }
  };
  guard(window);
  return true;
})()`;
}

/** Keys pressed for the assistant reach the page like the user's own; `typing` tells them apart. */
export function buildTypingScript(typing: boolean): string {
  return `(() => { const state = window[${JSON.stringify(KEY)}]; if (state) state.typing = ${typing}; return !!state; })()`;
}

/** Whether something was stopped since the last look. */
export function buildStoppedScript(): string {
  return `(() => { const state = window[${JSON.stringify(KEY)}]; const stopped = !!state && state.stopped === true; if (state) state.stopped = false; return stopped; })()`;
}

export function buildArmedScript(): string {
  return `(() => { const state = window[${JSON.stringify(KEY)}]; return !!state && state.armed === true && performance.now() - state.userAt >= ${USERS_MS}; })()`;
}
