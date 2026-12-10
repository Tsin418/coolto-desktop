import assert from "node:assert/strict";
import test from "node:test";

import { fetchPublicHttpsText } from "../src/net/fetch-public-https-text.js";
import { charsetParameter, decodeHtmlBytes } from "../src/net/html-charset.js";
import { decodeHtmlEntities, htmlToVisibleText } from "../src/net/html-visible-text.js";

// "中文岗位" encoded as GBK.
const GBK_ZHONGWEN_GANGWEI = [0xd6, 0xd0, 0xce, 0xc4, 0xb8, 0xda, 0xce, 0xbb];

function gbkPage(head: string): Uint8Array {
  const before = Buffer.from(`<html><head>${head}<title>`, "latin1");
  const after = Buffer.from("</title></head><body><p>", "latin1");
  const tail = Buffer.from(" responsibilities and requirements</p></body></html>", "latin1");
  return Buffer.concat([before, Buffer.from(GBK_ZHONGWEN_GANGWEI), after,
    Buffer.from(GBK_ZHONGWEN_GANGWEI), tail]);
}

test("HTML bytes honour the Content-Type charset", () => {
  assert.match(decodeHtmlBytes(gbkPage(""), "text/html; charset=GBK"), /中文岗位/u);
  assert.equal(charsetParameter("text/html; Charset=\"gb2312\""), "gb2312");
  assert.equal(charsetParameter("text/html"), undefined);
});

test("HTML bytes fall back to a <meta> charset declaration", () => {
  assert.match(decodeHtmlBytes(gbkPage("<meta charset=\"gb18030\">"), "text/html"), /中文岗位/u);
  const httpEquiv = "<meta http-equiv=\"Content-Type\" content=\"text/html; charset=gb2312\">";
  assert.match(decodeHtmlBytes(gbkPage(httpEquiv), null), /中文岗位/u);
});

test("HTML bytes default to UTF-8 and survive unknown charset labels", () => {
  const utf8 = Buffer.from("<p>中文岗位</p>", "utf8");
  assert.equal(decodeHtmlBytes(utf8, "text/html"), "<p>中文岗位</p>");
  assert.equal(decodeHtmlBytes(utf8, "text/html; charset=not-a-charset"), "<p>中文岗位</p>");
  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), utf8]);
  assert.equal(decodeHtmlBytes(bom, "text/html; charset=gbk"), "<p>中文岗位</p>");
});

test("HTML entities decode numerically and in a single pass", () => {
  assert.equal(decodeHtmlEntities("&#20013;&#x6587; &amp;lt;b&amp;gt; &lt;b&gt;"), "中文 &lt;b&gt; <b>");
  assert.equal(decodeHtmlEntities("&#0; &#xD800; &#1114112; &unknown;"), "&#0; &#xD800; &#1114112; &unknown;");
  assert.equal(htmlToVisibleText("<p>A&#160;B &bull;</p>"), "A B &bull;");
  assert.equal(htmlToVisibleText("<p>a😀b</p>", 2), "a😀");
});

test("public HTTPS fetch decodes a GBK career page end to end", async () => {
  const page = await fetchPublicHttpsText("https://jobs.example/gbk", {
    lookup: async () => [{ address: "203.0.113.10" }],
    fetch: async () => new Response(gbkPage(""), {
      status: 200,
      headers: { "content-type": "text/html; charset=gbk" },
    }),
  });
  assert.equal(page.title, "中文岗位");
  assert.match(page.text, /中文岗位 responsibilities/u);
});
