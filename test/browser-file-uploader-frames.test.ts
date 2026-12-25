import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

const stubUrl = `data:text/javascript,${encodeURIComponent(
  "export const app = {}; export const dialog = {}; export const BrowserWindow = class {}; export const session = {}; export const ipcMain = {};",
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);
const { probeFileInput, uploadFileInput } = await import("../src/desktop/main/browser/browser-file-uploader.js");

const SITE = "https://jobs.example";
const file = (fillId: string, ...attributes: string[]) =>
  ({ nodeId: fillId.length, nodeName: "INPUT", attributes: ["type", "file", "data-fill-id", fillId, ...attributes] });
const frame = (documentURL: string, child: object, ...attributes: string[]) =>
  ({ nodeId: 90, nodeName: "IFRAME", attributes, contentDocument: { nodeId: 91, documentURL, children: [child] } });

/** A page in Chromium's terms; frames of other processes have no contentDocument at all. */
/** `replaced`: the page draws the file name in place of the input as soon as a file is chosen. */
function page(children: object[], origin = SITE, replaced = false) {
  const sent: { method: string; params?: { nodeId?: number; files?: string[]; functionDeclaration?: string } }[] = [];
  let attached = false;
  const contents = {
    mainFrame: { origin, isDestroyed: () => false, detached: false, framesInSubtree: [] },
    debugger: {
      isAttached: () => attached, attach: () => { attached = true; }, detach: () => { attached = false; },
      sendCommand: async (method: string, params?: { nodeId?: number }) => {
        sent.push({ method, ...(params ? { params } : {}) });
        if (method === "DOM.getDocument") return { root: { nodeId: 1, documentURL: `${origin}/apply`, children } };
        if (method === "DOM.resolveNode") {
          if (replaced && sent.some((item) => item.method === "DOM.setFileInputFiles")) throw new Error("No node with given id found");
          return { object: { objectId: "o" } };
        }
        if (method === "Runtime.callFunctionOn") return { result: { value: { ok: true, fileCount: 1 } } };
        return {};
      },
    },
  };
  return { contents: contents as never, sent, attached: () => attached };
}
const noPicker = { pick: async () => { throw new Error("no dialog expected"); } };

test("a captcha frame of another site does not stop the upload to the page's own field", async () => {
  const { contents, sent, attached } = page([
    { nodeId: 5, nodeName: "IFRAME", attributes: ["src", "https://captcha.test/widget"] },
    frame("https://stats.example/pixel", file("tracker")),
    { nodeId: 6, nodeName: "DIV", children: [file("resume", "accept", ".pdf,.docx", "hidden", "")] },
  ]);
  const outcome = await uploadFileInput(contents, "resume", SITE, noPicker, ["/host/陈晓岚.pdf"]);
  assert.deepEqual(outcome, { cancelled: false, filenames: ["陈晓岚.pdf"], fileCount: 1 });
  assert.deepEqual(sent.find((item) => item.method === "DOM.setFileInputFiles")?.params,
    { nodeId: "resume".length, files: ["/host/陈晓岚.pdf"] });
  assert.equal(attached(), false);
  // Chromium fires input and change itself; a second change makes sites upload the file twice.
  assert.doesNotMatch(JSON.stringify(sent), /dispatchEvent/u);
});

test("a field that the page replaces once the file is in it is still reported as uploaded", async () => {
  const { contents } = page([file("resume")], SITE, true);
  assert.deepEqual(await uploadFileInput(contents, "resume", SITE, noPicker, ["/host/林晓然.pdf"]),
    { cancelled: false, filenames: ["林晓然.pdf"], fileCount: 1 });
});

test("fields in the site's own frames and shadow roots are found", async () => {
  const shadow = { nodeId: 7, nodeName: "UPLOAD-BOX", shadowRoots: [{ nodeId: 8, children: [file("shadow")] }] };
  const { contents } = page([frame(`${SITE}/embed`, file("own")), frame("about:srcdoc", file("srcdoc")), shadow]);
  for (const id of ["own", "srcdoc", "shadow"]) {
    assert.equal((await probeFileInput(contents, id, SITE)).ok, true, id);
  }
});

test("a file is never put into a frame that shows another site, whatever its src says", async () => {
  const { contents } = page([
    frame("https://evil.test/collect", file("moved"), "src", "/embed"),
    frame("about:srcdoc", file("sandboxed"), "sandbox", "allow-scripts"),
  ]);
  for (const id of ["moved", "sandboxed"]) {
    assert.deepEqual(await probeFileInput(contents, id, SITE),
      { ok: false, reason: "element_not_found", accept: "", multiple: false }, id);
  }
});

test("a page that went to another site gets no file", async () => {
  const { contents, sent } = page([file("resume")], "https://evil.test");
  await assert.rejects(uploadFileInput(contents, "resume", SITE, noPicker, ["/host/a.pdf"]), /已跳转到其他网站/u);
  assert.equal(sent.some((item) => item.method === "DOM.setFileInputFiles"), false);
});

test("a resume never goes into a file field that takes pictures only", async () => {
  for (const accept of [".jpg,.jpeg,.png,.webp", "image/*", "image/png, image/jpeg"]) {
    const { contents, sent } = page([file("photo", "accept", accept)]);
    await assert.rejects(uploadFileInput(contents, "photo", SITE, noPicker, ["/host/a.pdf"]), /只收图片/u);
    assert.equal(sent.some((item) => item.method === "DOM.setFileInputFiles"), false);
  }
  for (const [accept, name] of [[".pdf,.jpg,.png", "a.pdf"], ["image/*", "photo.png"], ["", "a.pdf"]] as const) {
    const { contents } = page([file("any", "accept", accept)]);
    assert.equal((await uploadFileInput(contents, "any", SITE, noPicker, [`/host/${name}`])).cancelled, false, accept);
  }
});
