import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { Problem } from "./http";
export async function readArtwork(request: Request) {
  const limit = 12 * 1024 * 1024;
  const mime = request.headers.get("content-type")?.split(";")[0] ?? "";
  const suffix = new Map([
    ["application/pdf", "pdf"],
    ["image/png", "png"],
    ["image/jpeg", "jpg"],
  ]).get(mime);
  if (!suffix) throw new Problem("فایل باید PDF، JPG یا PNG باشد.", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new Problem("فایل خالی است.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Problem("حجم فایل باید حداکثر ۱۲ مگابایت باشد.", 413);
    }
    chunks.push(value);
  }
  let specs = "";
  const bytes = Buffer.concat(chunks);
  try {
    if (suffix === "pdf") {
      if (bytes.subarray(0, 5).toString() !== "%PDF-") throw new Error();
      const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
      if (!pdf.getPageCount()) throw new Error();
      const page = pdf.getPage(0).getSize();
      specs =
        pdf.getPageCount() +
        " صفحه، صفحه اول " +
        [page.width, page.height]
          .map((n) => Math.round((n * 25.4) / 72))
          .join(" × ") +
        " میلی‌متر";
    } else {
      const file = sharp(bytes, {
        limitInputPixels: 80000000,
        failOn: "error",
      });
      const info = await file.metadata();
      if ("image/" + info.format !== mime || (info.pages ?? 1) > 1)
        throw new Error();
      specs =
        info.width +
        " × " +
        info.height +
        " پیکسل، " +
        info.space.toUpperCase() +
        (info.density ? "، " + info.density + " DPI" : "");
      await file.resize(1, 1).toBuffer();
    }
  } catch {
    throw new Problem(
      "فایل خوانده نشد. تصویر سالم یا PDF بدون رمز انتخاب کنید.",
      422,
    );
  }
  let stem = "";
  try {
    stem = decodeURIComponent(request.headers.get("x-file-name") ?? "")
      .split(/[\\/]/)
      .pop()!
      .replace(/\.[^.]*$/, "")
      .replace(/[^\p{L}\p{M}\p{N} _()-]/gu, "")
      .trim()
      .slice(0, 100);
  } catch {}
  return { bytes, mime, specs, name: (stem || "print") + "." + suffix };
}
