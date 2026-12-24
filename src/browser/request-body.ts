/** What a request asks its server to do, where the address does not say it. Only ever a reason to stop it. */
const NAMES = "(?:action|act|op|oper|opt|do|m|method|cmd|command|event|status|state|application_?status|step)";
const SENDS = "(?:submit(?:ted|_?application)?|appl(?:y|ied)|toudi|deliver(?:ed)?|send|sent|chat|greet)";
const JSON_SAYS = new RegExp(`"${NAMES}"\\s*:\\s*"${SENDS}"`, "iu");
const JSON_FLAG = /"(?:is_?submit(?:ted)?|submit|final_?submit)"\s*:\s*(?:true|1|"(?:true|1|y)")/iu;
const FORM_SAYS = new RegExp(`(?:^|&)${NAMES}=${SENDS}(?:&|$)`, "iu");
const PART_SAYS = new RegExp(`name="${NAMES}"\\r?\\n\\r?\\n${SENDS}\\r?\\n`, "iu");
/** GraphQL: one address for everything, and the name of the operation says which. */
const OPERATION = /"operationName"\s*:\s*"(\w+)"/iu;
const MUTATION = /\bmutation\s+(\w+)/u;
const HANDS_IN = /submit|toudi|deliver|start_?chat|send_?(?:message|greeting|resume)|(?:^|[a-z_])apply(?:To|For|Job|Now|$)|^apply/iu;
const ONLY_KEEPS = /draft|save|valid|check|preview|filter|search|parse/iu;

export function bodySends(body: string): boolean {
  if (JSON_SAYS.test(body) || JSON_FLAG.test(body) || FORM_SAYS.test(body) || PART_SAYS.test(body)) return true;
  const operation = OPERATION.exec(body)?.[1] ?? MUTATION.exec(body)?.[1] ?? "";
  return HANDS_IN.test(operation) && !ONLY_KEEPS.test(operation);
}
