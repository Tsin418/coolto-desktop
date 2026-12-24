/** Words in an address that does something the moment it is opened, on sites that act on a plain request. */
const ACTS = /(?:^|[/_.-])(?:submit|toudi|one-?click(?:-?apply)?|do-?_?(?:apply|submit|post|deliver)|(?:apply|send|deliver)-?_?(?:now|resume|message)|start-?chat|unsubscribe|withdraw)(?:$|[/_.?-])/iu;
const ACTION_QUERY = /[?&](?:action|act|do|op|method|cmd)=(?:submit|apply|send|deliver|toudi|post|chat|withdraw|delete)/iu;

/** Whether opening this address may already submit, apply or send something. */
export function addressActs(address: string | URL): boolean {
  let url: URL;
  try { url = new URL(address); } catch { return false; }
  return ACTS.test(url.pathname) || ACTION_QUERY.test(url.search);
}
