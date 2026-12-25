import { ADDRESS_RULES } from "../../../browser/acting-address.js";
import { SUBMIT_TEXT_PATTERN } from "./browser-send-words.js";

export const SEND_GUARD_KEY = "__coolto_send_guard";
const KEY = SEND_GUARD_KEY;
/** The review the app itself draws over the page: a click there is not a click on the page. */
const OWN_OVERLAY = "[id^=\"__coolto_review\"],[data-coolto-review-badge]";
/** What the user pressed a moment ago is still theirs, also when the assistant writes at the same time. */
export const USERS_MS = 800;

/**
 * What the assistant just did, and so what the page may do next. `write`: put a value into a field.
 * `click`: went on in a form, which may turn its page. `answer`: chose an answer: like `write`, and the
 * page stays. `look`: opened, closed or added something: no form is sent and the page stays.
 */
export type SendGuardMode = "write" | "click" | "answer" | "look";

/**
 * Stops a page from handing in its form on its own, for example once the last question is answered.
 * It stays until the user touches the page: what the user sends is never held up.
 */
export function buildArmScript(mode: SendGuardMode): string {
  return `(() => {
  const KEY = ${JSON.stringify(KEY)};
  const SENDS = new RegExp(${JSON.stringify(SUBMIT_TEXT_PATTERN.source)}, 'iu');
  const SENDS_TOO = /申請|投遞|應徵|應聘|發送|傳送|遞交/;
  const REACHES = /立即沟通|继续沟通|打(?:个)?招呼|交换(?:微信|电话|手机|联系)|发(?:送)?简历|接受(?:邀请|offer)|撤回|(?:立即|确认|去)?(?:支付|付款|购买)|确认(?:下单|开通)|(?:签署|注销|删除)(?:$|账号|简历|申请|协议)|\\b(?:easy apply|say hi|withdraw|accept offer|pay now|buy now|subscribe|delete (?:account|application|resume))\\b/i;
  const SEARCHES = /search|filter|query|搜索|搜尋|筛选|篩選|查找|查询/i;
  const RULES = ${JSON.stringify(Object.fromEntries(Object.entries(ADDRESS_RULES).map(([name, rule]) => [name, rule.source])))};
  const rule = (name, text) => new RegExp(RULES[name], 'iu').test(text);
  const state = window[KEY] || (window[KEY] = { armed: false, mode: '', stopped: false, held: false, typing: false, userAt: -1e9 });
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
  /** 'sends': the application may go out. 'form': another form that nobody asked to send. */
  const stops = (form, by) => {
    if (!state.armed || performance.now() - state.userAt < ${USERS_MS} || attr(form, 'method').toLowerCase() === 'dialog') return '';
    const doc = form.ownerDocument;
    const address = attr(by, 'formaction') || attr(form, 'action');
    if (acts(address, doc)) return 'sends';
    const buttons = Array.from(form.querySelectorAll('button,input[type="submit"],input[type="image"],[role="button"]'));
    const sends = by ? says(by) : buttons.some(says);
    if (sends) return 'sends';
    if (state.mode === 'click') return '';
    if (state.mode === 'look') return 'form';
    if (isPostback(form)) return '';
    const target = attr(form, 'target');
    if (target && Array.from(doc.querySelectorAll('iframe')).some((frame) => frame.name === target)) return '';
    const gets = (attr(form, 'method') || 'get').toLowerCase() === 'get';
    const isForm = !gets || !address && !SEARCHES.test([attr(form, 'role'), attr(form, 'class'), form.id, form.innerText,
      ...Array.from(form.querySelectorAll('input')).map((item) => item.type + ' ' + item.placeholder)].join(' '));
    return isForm ? 'sends' : '';
  };
  const holds = (form, by) => {
    const what = stops(form, by);
    if (what === 'sends') state.stopped = true;
    if (what === 'form') state.held = true;
    return what !== '';
  };
  const onSubmit = (event) => {
    const form = event.target;
    if (!form || form.tagName !== 'FORM' || !holds(form, event.submitter)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  /** The page presses a button that sends by itself, once a field is filled in or a moment later. */
  const onClick = (event) => {
    if (event.isTrusted || !state.armed || performance.now() - state.userAt < ${USERS_MS}) return;
    const from = event.composedPath ? event.composedPath()[0] : event.target;
    const button = from && from.closest && from.closest('button,a,[role="button"],input[type="button"],input[type="submit"],input[type="image"]');
    // What the assistant itself presses was judged before.
    const own = state.own;
    if (!button || own && (own.contains(button) || button.contains(own))) return;
    const text = [button.innerText, attr(button, 'aria-label'), button.tagName === 'INPUT' ? button.value : ''].join(' ').trim();
    if (text.length > 24 || !SENDS.test(text) && !SENDS_TOO.test(text) && !REACHES.test(text)) return;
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
        view.addEventListener('click', onClick, true);
        for (const name of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) view.addEventListener(name, onUser, true);
        const proto = view.HTMLFormElement.prototype;
        const submit = proto.submit;
        proto.submit = function () {
          return holds(this, null) ? undefined : submit.call(this);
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

/** Whether a form that does not hand in the application was held back since the last look. */
export function buildHeldScript(): string {
  return `(() => { const state = window[${JSON.stringify(KEY)}]; const held = !!state && state.held === true; if (state) state.held = false; return held; })()`;
}

/** Addresses of the frames of this page that hold a form a person can see: such a frame is a page of its own. */
export function buildFormFramesScript(): string {
  return `(() => Array.from(document.querySelectorAll('iframe')).flatMap((frame) => {
  try {
    const box = frame.getBoundingClientRect();
    const view = frame.contentWindow;
    return box.width >= 200 && box.height >= 100 && view.document.querySelector('input:not([type="hidden"]),textarea,select') ? [view.location.href] : [];
  } catch (e) { return []; }
}).slice(0, 20))()`;
}

export function buildArmedScript(): string {
  return `(() => { const state = window[${JSON.stringify(KEY)}]; return !!state && state.armed === true && performance.now() - state.userAt >= ${USERS_MS}; })()`;
}
