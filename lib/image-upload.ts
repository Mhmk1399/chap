import sharp from "sharp";
import { Problem } from "./shop";

const sizeLimit = 8 * 1024 * 1024;
export async function prepareImage(request: Request) {
  const mime = request.headers.get("content-type")?.split(";")[0].toLowerCase();
  if (!mime || !["image/jpeg", "image/png", "image/webp"].includes(mime))
    throw new Problem("فقط تصویر JPG، PNG یا WebP پذیرفته می‌شود.", 415);
  const tooLarge = () =>
    new Problem("حجم هر تصویر باید حداکثر ۸ مگابایت باشد.", 413);
  if (Number(request.headers.get("content-length")) > sizeLimit)
    throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new Problem("فایل تصویر خالی است.");
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > sizeLimit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  if (!total) throw new Problem("فایل تصویر خالی است.");
  try {
    const file = sharp(Buffer.concat(chunks), {
      limitInputPixels: 40000000,
      failOn: "error",
    });
    const info = await file.metadata();
    if (mime !== "image/" + info.format || (info.pages ?? 1) > 1)
      throw new Problem("نوع تصویر معتبر نیست یا تصویر متحرک است.", 415);
    const full = await file
      .rotate()
      .resize(1920, 1920, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
    const thumb = await sharp(full)
      .resize(560, 560, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    return { full, thumb };
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem(
      "تصویر خوانده نشد. یک فایل سالم با حداکثر ۴۰ مگاپیکسل انتخاب کنید.",
      422,
    );
  }
}
