import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { prepareImage } from "../lib/image-upload";
import { parseImages } from "../lib/media";
import { parseProduct } from "../lib/admin";
import { catalog } from "../lib/catalog";
import { Problem } from "../lib/shop";
import { writable, owner } from "../lib/access";

function upload(body: Uint8Array, mime = "image/png") {
  return new Request("http://localhost/api/admin/images", {
    method: "POST",
    body: new Uint8Array(body),
    headers: { "content-type": mime },
  });
}

test("cover order is preserved and removing the last image is explicit", () => {
  const images = [randomUUID(), randomUUID()];
  const product = { ...catalog[0], active: true };
  const saved = parseProduct({ ...product, images });
  assert.deepEqual(saved.images, images);
  assert.deepEqual(parseProduct(product, saved).images, images);
  assert.deepEqual(parseProduct({ ...product, images: [] }, saved).images, []);
  assert.deepEqual(
    parseProduct({ ...product, images: images.slice().reverse() }, saved)
      .images?.[0],
    images[1],
  );
});
test("gallery only accepts up to twelve distinct ids", () => {
  assert.equal(
    parseImages(Array.from({ length: 12 }, () => randomUUID())).length,
    12,
  );
  const id = randomUUID();
  for (const input of [
    null,
    ["https://example.com/image.jpg"],
    [id, id],
    Array.from({ length: 13 }, () => randomUUID()),
  ])
    assert.throws(() => parseImages(input), Problem);
});
test("product write permission is required", () => {
  for (const level of ["none", "read"] as const)
    assert.throws(
      () =>
        writable(
          {
            ...owner,
            owner: false,
            permissions: { ...owner.permissions, products: level },
          },
          "products",
        ),
      Problem,
    );
});
test("upload produces bounded WebP versions without EXIF", async () => {
  const original = await sharp({
    create: { width: 2400, height: 1200, channels: 3, background: "navy" },
  })
    .png()
    .withMetadata()
    .toBuffer();
  const { full, thumb } = await prepareImage(upload(original));
  const meta = await sharp(full).metadata();
  assert.equal(meta.width, 1920);
  assert.equal(meta.format, "webp");
  assert.equal(meta.exif, undefined);
  assert.equal((await sharp(thumb).metadata()).width, 560);
});
test("corrupt, oversized and mislabelled files are refused", async () => {
  const original = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  await assert.rejects(prepareImage(upload(original, "image/jpeg")), Problem);
  await assert.rejects(
    prepareImage(upload(original, "image/svg+xml")),
    Problem,
  );
  await assert.rejects(prepareImage(upload(Buffer.from("invalid"))), Problem);
  await assert.rejects(
    prepareImage(upload(new Uint8Array(8 * 1024 * 1024 + 1))),
    { status: 413 },
  );
});
