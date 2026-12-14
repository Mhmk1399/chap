import { randomUUID } from "node:crypto";
import { Images } from "@/models/media";
import { Problem } from "./shop";

export const imageId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function parseImages(input: unknown): string[] {
  if (
    !Array.isArray(input) ||
    input.length > 12 ||
    new Set(input).size !== input.length ||
    input.some((id) => typeof id !== "string" || !imageId.test(id))
  )
    throw new Problem("حداکثر ۱۲ تصویر معتبر و غیرتکراری انتخاب کنید.");
  return input;
}
export function draftExpiry() {
  return new Date(Date.now() + 24 * 60 * 60 * 1000);
}

// A draft can be attached only once, by its uploader. The unique claim also
// protects another writer's media when an optimistic revision check fails.
export async function saveWithImages(
  uploader: string,
  previous: string[],
  next: string[],
  save: () => Promise<void>,
) {
  const added = next.filter((id) => !previous.includes(id));
  const removed = previous.filter((id) => !next.includes(id));
  const claim = randomUUID();
  try {
    if (added.length) {
      const result = await Images.updateMany(
        {
          _id: { $in: added },
          uploader,
          expires: { $gt: new Date() },
          claim: { $exists: false },
        },
        { $set: { claim }, $unset: { expires: 1 } },
      );
      if (result.modifiedCount !== added.length)
        throw new Problem(
          "یک تصویر در دسترس نیست یا منقضی شده است. دوباره بارگذاری کنید.",
          409,
        );
    }
    await save();
  } catch (error) {
    if (added.length)
      await Images.updateMany(
        { _id: { $in: added }, claim },
        { $unset: { claim: 1 }, $set: { expires: draftExpiry() } },
      );
    throw error;
  }
  await discardImages(removed);
}
export async function discardImages(ids: string[]) {
  if (ids.length) await Images.deleteMany({ _id: { $in: ids } });
}
