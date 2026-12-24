import { createSign, generateKeyPairSync } from "node:crypto";

/** A certificate that signs itself, made on the spot so that no key has to be kept in the repository. */
export function testCertificate(name: string, days = 2): { key: string; cert: string } {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const algorithm = sequence(oid("1.2.840.10045.4.3.2"));
  const subject = sequence(der(0x31, sequence(oid("2.5.4.3"), der(0x0c, Buffer.from(name)))));
  const time = (offset: number): Buffer => der(0x17,
    Buffer.from(`${new Date(Date.now() + offset * 86_400_000).toISOString().replace(/[-:T]/gu, "").slice(2, 14)}Z`));
  const extension = (id: string, value: Buffer): Buffer => sequence(oid(id), der(0x04, value));
  const body = sequence(
    der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, Buffer.from([1 + Math.floor(Math.random() * 120)])),
    algorithm, subject, sequence(time(-1), time(days)), subject, publicKey.export({ type: "spki", format: "der" }),
    der(0xa3, sequence(
      extension("2.5.29.17", sequence(der(0x82, Buffer.from(name)))),
      extension("2.5.29.19", sequence(der(0x01, Buffer.from([0xff])))),
    )),
  );
  const signature = createSign("sha256").update(body).sign(privateKey);
  const certificate = sequence(body, algorithm, der(0x03, Buffer.concat([Buffer.from([0]), signature])));
  return {
    key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    cert: `-----BEGIN CERTIFICATE-----\n${certificate.toString("base64").replace(/.{64}/gu, "$&\n").trim()}\n-----END CERTIFICATE-----\n`,
  };
}

function der(tag: number, content: Buffer): Buffer {
  const { length } = content;
  const size = length < 128 ? [length] : length < 256 ? [0x81, length] : [0x82, length >> 8, length & 255];
  return Buffer.concat([Buffer.from([tag, ...size]), content]);
}

function sequence(...items: Buffer[]): Buffer {
  return der(0x30, Buffer.concat(items));
}

function oid(value: string): Buffer {
  const [first, second, ...rest] = value.split(".").map(Number) as [number, number, ...number[]];
  return der(0x06, Buffer.from([first * 40 + second, ...rest.flatMap((item) => {
    const bytes = [item & 127];
    for (let left = item >> 7; left > 0; left >>= 7) bytes.unshift((left & 127) | 128);
    return bytes;
  })]));
}
