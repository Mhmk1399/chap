import { randomUUID } from "node:crypto";
import { requireAdmin } from "@/lib/admin-auth";
import { writable } from "@/lib/access";
import { endpoint, Problem } from "@/lib/shop";
import { Images } from "@/models/media";
import { prepareImage } from "@/lib/image-upload";
import { draftExpiry } from "@/lib/media";

export function POST(request: Request) {
  return endpoint(async () => {
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== request.headers.get("host"))
      throw new Problem("مبدأ مجاز نیست.", 403);
    const viewer = await requireAdmin();
    writable(viewer, "products");
    const file = await prepareImage(request);
    const id = randomUUID();
    await Images.create({
      _id: id,
      uploader: viewer.username,
      expires: draftExpiry(),
      ...file,
    });
    return { id };
  });
}
