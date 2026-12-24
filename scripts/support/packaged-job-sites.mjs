/**
 * The public job sources a search for experienced hires asks, answered on this computer. The app
 * only reads https, so this makes its own certificate and lets the checked app accept just that one.
 */
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { createServer } from "node:https";

/**
 * The sources asked for the keyword below; the last one is asked in English words. Named here, not
 * learned from the app: a request for any other host fails and is reported.
 */
export const JOB_SITE_HOSTS = ["careers.tencent.com", "talent.didiglobal.com", "talent.baidu.com", "jobs.workable.com"];

export const FOUND_JOB = {
  keyword: "服务端", company: "腾讯", title: "打包检查服务端开发工程师", location: "深圳",
  duty: "负责支付网关的服务端开发与容量治理。", requirement: "熟悉 Go 与 MySQL，有高并发经验。",
};

export async function startJobSites() {
  const seen = { hosts: new Set() };
  const { key, cert, spki } = selfSigned();
  const server = createServer({ key, cert }, (request, response) => {
    const host = (request.headers.host ?? "").split(":")[0];
    seen.hosts.add(host);
    const data = host === "careers.tencent.com" ? tencent(request.url ?? "")
      : host === "jobs.workable.com" ? { jobs: [], totalSize: 0 } : undefined;
    response.writeHead(data ? 200 : 503, { "content-type": "application/json; charset=utf-8" });
    response.end(data ? JSON.stringify(data) : "{}");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address();
  return {
    seen,
    rules: JOB_SITE_HOSTS.map((host) => `MAP ${host} 127.0.0.1:${port}`),
    args: [`--ignore-certificate-errors-spki-list=${spki}`],
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
  };
}

function tencent(url) {
  const post = {
    PostId: "900001", RecruitPostName: FOUND_JOB.title, LocationName: FOUND_JOB.location,
    Responsibility: FOUND_JOB.duty, Requirement: FOUND_JOB.requirement,
    LastUpdateTime: new Date().toISOString(),
  };
  if (url.includes("/post/Query")) return { Data: { Count: 1, Posts: [post] } };
  return url.includes("/post/ByPostId") ? { Data: post } : undefined;
}

/** A certificate for the hosts above, written out in DER: Node makes keys but no certificates. */
function selfSigned() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const spki = publicKey.export({ type: "spki", format: "der" });
  const algorithm = seq(Buffer.from("06092a864886f70d01010b0500", "hex")); // sha256WithRSAEncryption
  const name = seq(tlv(0x31, seq(Buffer.from("0603550403", "hex"), tlv(0x0c, Buffer.from("coolto-check")))));
  const day = (offset) => tlv(0x18, Buffer.from(
    new Date(Date.now() + offset * 86_400_000).toISOString().replace(/[-:T]|\.\d+/gu, "")));
  const names = seq(...JOB_SITE_HOSTS.map((host) => tlv(0x82, Buffer.from(host))));
  const extensions = tlv(0xa3, seq(seq(Buffer.from("0603551d11", "hex"), tlv(0x04, names))));
  const body = seq(tlv(0xa0, tlv(0x02, Buffer.from([2]))), tlv(0x02, Buffer.concat([Buffer.from([1]), randomBytes(8)])),
    algorithm, name, seq(day(-1), day(2)), name, spki, extensions);
  const der = seq(body, algorithm, tlv(0x03, Buffer.concat([Buffer.from([0]), sign("sha256", body, privateKey)])));
  return {
    key: privateKey.export({ type: "pkcs8", format: "pem" }),
    cert: `-----BEGIN CERTIFICATE-----\n${der.toString("base64").match(/.{1,64}/gu).join("\n")}\n-----END CERTIFICATE-----\n`,
    spki: createHash("sha256").update(spki).digest("base64"),
  };
}

const seq = (...parts) => tlv(0x30, Buffer.concat(parts));

function tlv(tag, value) {
  const length = value.length < 128 ? [value.length]
    : value.length < 256 ? [0x81, value.length] : [0x82, value.length >> 8, value.length & 255];
  return Buffer.concat([Buffer.from([tag, ...length]), value]);
}
