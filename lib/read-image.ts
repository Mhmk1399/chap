import { requireAdmin } from "./admin-auth";
import { connect } from "./db";
import { imageId } from "./media";
import { Problem } from "./shop";
import { Images } from "@/models/media";
import { Products } from "@/models/product";

export async function readImage(request: Request, id: string, admin: boolean) {
  const missing = () =>
    new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  if (!imageId.test(id)) return missing();
  try {
    await connect();
    const me = admin ? await requireAdmin() : null;
    if (me?.permissions.products === "none")
      return new Response(null, { status: 403 });
    const attached = await Products.exists({
      images: id,
      ...(admin ? {} : { active: true }),
    });
    if (!attached && !me) return missing();
    const field =
      new URL(request.url).searchParams.get("thumb") === "1" ? "thumb" : "full";
    const media = await Images.findOne({
      _id: id,
      ...(!attached
        ? { uploader: me?.username, expires: { $gt: new Date() } }
        : {}),
    }).select(field);
    if (!media) return missing();
    const headers = {
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": admin ? "private, no-store" : "public, no-cache",
      ETag: '"' + id + "-" + field + '"',
    };
    if (!admin && request.headers.get("if-none-match") === headers.ETag)
      return new Response(null, { status: 304, headers });
    return new Response(new Uint8Array(media[field]), { headers });
  } catch (error) {
    return new Response(null, {
      status: error instanceof Problem ? error.status : 503,
    });
  }
}
