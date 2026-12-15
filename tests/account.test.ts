import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { addresses } from "../lib/account";
import { readArtwork } from "../lib/print-files";

test("saved addresses normalize Persian digits and enforce length and count", () => {
  const address = {
    title: "خانه",
    city: "تهران",
    street: "خیابان بهار پلاک ۵",
    postalCode: "۱۲۳۴۵-۶۷۸۹۰",
  };
  assert.equal(addresses([address])[0].postalCode, "1234567890");
  assert.throws(() => addresses([{ ...address, postalCode: "123" }]));
  assert.throws(() => addresses(Array(11).fill(address)));
});
function upload(body: ArrayBuffer, mime = "application/pdf") {
  return readArtwork(
    new Request("http://localhost/", {
      method: "POST",
      body,
      headers: { "content-type": mime, "x-file-name": "../front.exe" },
    }),
  );
}
test("artwork keeps PDF bytes and derives safe file extension", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = Uint8Array.from(await pdf.save());
  const result = await upload(bytes.buffer);
  assert.deepEqual(result.bytes, Buffer.from(bytes));
  assert.equal(result.name, "front.pdf");
  await assert.rejects(upload(bytes.buffer, "image/png"), { status: 422 });
});
test("rejects malformed, unsupported and oversized artwork", async () => {
  await assert.rejects(upload(new ArrayBuffer(8)), { status: 422 });
  await assert.rejects(upload(new ArrayBuffer(8), "text/html"), {
    status: 415,
  });
  await assert.rejects(upload(new ArrayBuffer(12 * 1024 * 1024 + 1)), {
    status: 413,
  });
});
