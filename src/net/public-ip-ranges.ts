import { BlockList, isIP } from "node:net";

/** IPv4 blocks that IANA lists as not globally reachable, plus multicast and reserved space. */
const NON_PUBLIC_IPV4: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8], ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT; also Tailscale-style private networks
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, including cloud metadata services
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
];

/** Special-purpose blocks inside 2000::/3; everything outside 2000::/3 is refused as a whole. */
const NON_PUBLIC_GLOBAL_IPV6: ReadonlyArray<readonly [string, number]> = [
  ["2001::", 23], // Teredo, ORCHID, benchmarking
  ["2001:db8::", 32], ["3fff::", 20], // documentation
];

const nonPublicIpv4 = blockList(NON_PUBLIC_IPV4, "ipv4");
const nonPublicGlobalIpv6 = blockList(NON_PUBLIC_GLOBAL_IPV6, "ipv6");
const benchmarkIpv4 = blockList([["198.18.0.0", 15]], "ipv4");

/** True for every address that is not a public, globally routable one (or not an address at all). */
export function isPrivateOrLocalIp(address: string): boolean {
  const host = bareAddress(address);
  const version = isIP(host);
  if (version === 4) return nonPublicIpv4.check(host, "ipv4");
  if (version !== 6) return true;
  const groups = ipv6Groups(host);
  const embedded = embeddedIpv4(groups);
  if (embedded) return isPrivateOrLocalIp(embedded);
  if ((groups[0]! & 0xe000) !== 0x2000) return true;
  return nonPublicGlobalIpv6.check(host, "ipv6");
}

/** Proxy clients in fake-IP mode answer every lookup from 198.18.0.0/15. */
export function isFakeIpAnswer(address: string): boolean {
  return isIP(address) === 4 && benchmarkIpv4.check(address, "ipv4");
}

export function bareAddress(address: string): string {
  return address.replace(/^\[|\]$/g, "").replace(/%.*$/u, "");
}

/** The IPv4 destination of mapped (::ffff:0:0/96), NAT64 (64:ff9b::/96) and 6to4 (2002::/16) addresses. */
function embeddedIpv4(groups: readonly number[]): string | undefined {
  const zero = (from: number, to: number) => groups.slice(from, to).every((group) => group === 0);
  const mapped = zero(0, 5) && groups[5] === 0xffff;
  const nat64 = groups[0] === 0x64 && groups[1] === 0xff9b && zero(2, 6);
  if (mapped || nat64) return dotted(groups[6]!, groups[7]!);
  if (groups[0] === 0x2002) return dotted(groups[1]!, groups[2]!);
  return undefined;
}

function dotted(high: number, low: number): string {
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
}

function ipv6Groups(address: string): number[] {
  // The URL parser yields one canonical spelling, with any dotted tail folded into hex groups.
  const canonical = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const [head = "", tail] = canonical.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const gap = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array<string>(gap).fill("0"), ...right]
    .map((group) => Number.parseInt(group, 16));
}

function blockList(
  ranges: ReadonlyArray<readonly [string, number]>,
  family: "ipv4" | "ipv6",
): BlockList {
  const list = new BlockList();
  for (const [network, prefix] of ranges) list.addSubnet(network, prefix, family);
  return list;
}
