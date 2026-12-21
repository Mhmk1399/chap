import { randomUUID } from "node:crypto";

import { requireCustomer } from "./account";
import { requireAdmin } from "./admin-auth";
import { writable } from "./access";
import { Problem } from "./http";
import { connect } from "./db";
import { Artworks } from "@/models/artwork";
import { Cart, editable } from "@/models/cart";
import { Order } from "@/models/order";
import type { PrintFile } from "./types";

import { readArtwork } from "./validate-artwork";
export { readArtwork } from "./validate-artwork";
export async function attachment(request: Request) {
  const { key } = await requireCustomer();
  const params = new URL(request.url).searchParams;
  const sku = params.get("sku"),
    side = params.get("side");
  if (!sku || (side !== "front" && side !== "back"))
    throw new Problem("کالا یا وجه چاپ معتبر نیست.");
  const draft = await Cart.findOne({
    owner: key,
    ...editable,
    "items.sku": sku,
  }).lean();
  const item = draft?.items.find((i) => i.sku === sku);
  if (!draft || !item) throw new Problem("این ردیف در سبد خرید نیست.", 404);
  const old = item.files?.find((f) => f.side === side);
  const files: PrintFile[] = item.files?.filter((f) => f.side !== side) ?? [];
  let id: string | undefined;
  if (request.method === "POST") {
    const { bytes, mime, name, specs } = await readArtwork(request);
    id = randomUUID();
    await Artworks.create({ _id: id, owner: key, bytes, mime, name });
    files.push({ specs, id, name, side, size: bytes.length });
  } else if (!old) throw new Problem("پیوست یافت نشد.", 404);
  const result = await Cart.updateOne(
    {
      _id: draft._id,
      owner: key,
      ...editable,
      revision: draft.revision,
      "items.sku": sku,
    },
    { $set: { "items.$.files": files }, $inc: { revision: 1 } },
    { runValidators: true },
  );
  if (!result.modifiedCount) {
    if (id) await Artworks.deleteOne({ _id: id, owner: key });
    throw new Problem("سبد تغییر کرد. صفحه را تازه‌سازی کنید.", 409);
  }
  if (old) await Artworks.deleteOne({ _id: old.id, owner: key });
  const items = draft.items.map((i) => (i.sku === sku ? { ...i, files } : i));
  return {
    items,
    total: items.reduce((sum, i) => sum + i.price, 0),
    revision: draft.revision + 1,
  };
}

export async function download(id: string, admin: boolean) {
  try {
    await connect();
    if (admin) writable(await requireAdmin(), "orders");
    const filter = {
      "items.files.id": id,
      ...(admin ? {} : { owner: (await requireCustomer()).key }),
    };
    const purchase =
      (await Order.findOne(filter, "owner").lean()) ??
      (!admin && (await Cart.findOne(filter, "owner").lean()));
    if (!purchase) return new Response(null, { status: 404 });
    const file = await Artworks.findOne({ _id: id, owner: purchase.owner });
    if (!file) return new Response(null, { status: 404 });
    const name = encodeURIComponent(file.name)
      .replaceAll("(", "%28")
      .replaceAll(")", "%29");
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "Content-Type": file.mime,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Disposition": "attachment; filename*=UTF-8''" + name,
      },
    });
  } catch (e) {
    return new Response(null, {
      status: e instanceof Problem ? e.status : 503,
    });
  }
}
