/** Words in an address that does something the moment it is opened, on sites that act on a plain request. */
const ACTS = /(?:^|[/_.-])(?:submit|toudi|one-?click(?:-?apply)?|do-?_?(?:apply|submit|post|deliver)|(?:apply|send|deliver)-?_?(?:now|resume|message)|start-?chat|unsubscribe|withdraw)(?:$|[/_.?-])/iu;
const ACTION_QUERY = /[?&](?:action|act|do|op|method|cmd)=(?:submit|apply|send|deliver|toudi|post|chat|withdraw|delete)/iu;

/** Whether opening this address may already submit, apply or send something. */
export function addressActs(address: string | URL): boolean {
  let url: URL;
  try { url = new URL(address); } catch { return false; }
  return ACTS.test(url.pathname) || ACTION_QUERY.test(url.search);
}

const EDGE = "(?:^|[/_.=&?-])";
const END = "(?=$|[/_.=&?-])";
/** The last word of an address that keeps or checks what is typed, or counts visits: nothing goes to the employer. */
const ONLY_KEEPS = new RegExp(`${EDGE}(?:drafts?|auto-?save|save|temp|validat\\w*|verify|check|parse|parser|upload|preview|suggest\\w*|search)${END}[^/]*/?$` +
  "|^/(?:[^/]+/){0,3}(?:logs?|track(?:ing)?|metrics?|analytics|collect|events?|beacon)(?:/|$)", "u");
const POSTS = new RegExp(`${EDGE}(?:submit|submission|submissions|toudi|deliver|delivery|greet|add-?friend|friend/add|exchange-?(?:phone|wechat|contact))${END}`, "u");
const POSTS_LAST = /\/(?:apply|send|apply-?(?:job|position|resume|now)|job-?apply|resume-?send)(?:\.\w+)?\/?$/u;
const POSTS_QUERY = /[?&](?:op|action|act|do|method|cmd|operation|operation-name)=[^&]*(?:submit|apply-?(?:now|job)|deliver|toudi)/u;

/** The last step of a form or a test, named by what the page then calls it. */
const ENDS = /\/(?:[\w-]*(?:apply|application|survey|exam|assessment|questionnaire|quiz|resume|candidate|interview)[\w-]*)\/(?!(?:pars\w+|files?|photos?|avatar|educations?|works?|projects?|sections?|items?)\/)(?:[^/]+\/){0,2}(?:finish|finali[sz]e|complete|confirm|commit)\/?$/u;
const AND_SENDS = /(?:and|then)-?(?:submit|apply|deliver)/u;

/** A message over an open socket that greets, applies or writes to somebody. */
const SOCKET_SENDS = /"(?:type|cmd|event|action|op|method|kind|msg_?type)"\s*:\s*"[\w.:/-]*(?:greet(?:ing)?|start_?chat|chat_?start|apply|submit|toudi|deliver|send_?(?:msg|message|resume|greeting)|message|msg)"/u;

/** The same rules for a script that runs in the page. */
export const ADDRESS_RULES = {
  socketSends: SOCKET_SENDS,
  acts: ACTS, actionQuery: ACTION_QUERY, onlyKeeps: ONLY_KEEPS, andSends: AND_SENDS, posts: POSTS, postsLast: POSTS_LAST, ends: ENDS, postsQuery: POSTS_QUERY,
} as const;

const spelledOut = (text: string): string => text.replace(/([a-z0-9])([A-Z])/gu, "$1-$2").toLowerCase();

/** Whether the address keeps, checks or counts something, so that the body need not be read. */
export function addressOnlyKeeps(address: string): boolean {
  try { return ONLY_KEEPS.test(spelledOut(new URL(address).pathname)); } catch { return false; }
}

/** Whether a request a page makes on its own hands in the application, judged by its address. */
export function requestSends(method: string, address: string): boolean {
  if (/^(?:GET|HEAD|OPTIONS)$/iu.test(method)) return false;
  let url: URL;
  try { url = new URL(address); } catch { return false; }
  const [path, query] = [spelledOut(url.pathname), spelledOut(url.search)];
  if (AND_SENDS.test(path + query)) return true;
  if (ONLY_KEEPS.test(path)) return false;
  return addressActs(url) || POSTS.test(path) || POSTS_LAST.test(path) || ENDS.test(path) || POSTS_QUERY.test(query);
}

const GETS = /(?:^|[/_-])(?:submit|toudi|deliver|apply-?(?:now|job)|send-?(?:resume|message))(?:\.(?:php|jsp|aspx?|ashx|do|action|json))?\/?$/u;

/** The same for a request that only reads, as old sites send with a script or a picture. A page of that name is none. */
export function readSends(address: string): boolean {
  let url: URL;
  try { url = new URL(address); } catch { return false; }
  return GETS.test(spelledOut(url.pathname)) || ACTION_QUERY.test(url.search);
}

const LAST = "(?:/v?\\d+)?(?:\\.\\w+)?/?$";
const THEIRS = "(?:hr|recruiters?|employers?|boss|compan(?:y|ies)|jobs?|positions?|candidates?)";
/** Tells others, answers them, gives something up or changes who may see the user. A list of invitations only shows them. */
const TELLS = new RegExp([
  `[/:](?:[\\w-]+-)?(?:share|publish|refer|invite|forward|unlock|grant|accept|decline|reject|join|subscribe)(?:-(?:to|with|for)-[\\w-]+|-(?:resume|cv|profile|contact))?${LAST}`,
  // "/confirm-attendance", "/share-my-profile": whatever stands beside the word, unless that only names something about it.
  `[/:](?:[\\w-]+-)?(?:share|refer|invite|forward|unlock|accept|decline|notify|nudge|exchange|attend(?:ance)?|rsvp|opt-in|express-interest|reveal|like|open-to|apply|send|submit|deliver|waive|push-to)(?!-(?:options?|counts?|settings?|status|dates?|times?|types?|reasons?|lists?|info|forms?|drafts?|data|answers?|records?|history)\\b)(?:-[\\w-]+)?${LAST}`,
  `[/:](?:share|referral|invitation|message|chat|conversation|friend|appointment|booking|order|payment|contact)s?/(?:create|add|new|send|start|confirm|request|pay)${LAST}`,
  `[/:](?:pay|(?:referral|booking|appointment|payment)s?)${LAST}`, `/(?:agreement|contract)s?/(?:[^/]+/)?sign[\\w-]*${LAST}`, `/(?:e?mail|sms)s?/(?:[^/]+/)?(?:dispatch|deliver|reply)${LAST}`, `/(?:im|chat|conversation|hr)s?/(?:[^/]+/)?messages?${LAST}`, `/${THEIRS}/(?:[^/]+/)?(?:contact|call|phone)${LAST}`,
  `[/:](?:set-?|update-?)?(?:[\\w-]+-)?(?:visibility|visible|open-?to-?work|make-?public|set-?public|background-?check|talent-?(?:pool|community))${LAST}`,
  `/(?:offer|contract|agreement)s?/(?:[^/]+/)?(?:sign|confirm|reply)${LAST}`, `/(?:resume|cv|application|account)s?/(?:[^/]+/)?(?:delete|remove|cancel|authori[sz]e)${LAST}`,
].join("|"), "u");
/** Whose names those words have as well: the choice about cookies, and what only counts or signs an upload. */
const OWN_MATTER = /cookie|gdpr|consent\/(?:reject|decline|deny)|\/(?:logs?|track(?:ing)?|metrics?|analytics|oss|cos|upload)\//u;
const DELETES = /\/(?:resumes?|cv|applications?|accounts?|profiles?|attachments?|offers?|interviews?)(?:\/[^/]+)?\/?$/u;

/**
 * Whether a request does something in the user's name that a look, an answer or a way out never asks for. Asked only
 * after such a press: going on in a form may store what the user agreed to on that page.
 */
export function requestTells(method: string, address: string): boolean {
  if (/^(?:GET|HEAD|OPTIONS)$/iu.test(method)) return false;
  let path: string;
  try { path = spelledOut(new URL(address).pathname).replaceAll("_", "-"); } catch { return false; }
  return !OWN_MATTER.test(path) && (TELLS.test(path) || /^DELETE$/iu.test(method) && DELETES.test(path) && !ONLY_KEEPS.test(path));
}

/** A new application, unless the request says that it is a draft. Right after a question is answered nobody asked for one. */
export function createsApplication(method: string, address: string, body: string): boolean {
  if (!/^POST$/iu.test(method) || /draft|"(?:status|state)"\s*:\s*"(?:new|started|in_?progress)/iu.test(body)) return false;
  try { return /\/(?:job-?)?applications?\/?$/u.test(spelledOut(new URL(address).pathname)); } catch { return false; }
}
