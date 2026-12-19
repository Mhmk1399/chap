import sharp from "sharp";
import { Sellers } from "@/models/seller";
import { Problem } from "./http";
import { sellerKeys, sellerFields, type Seller } from "./seller-fields";
export function getSeller() {
  return Sellers.findById("invoice", "-_id").lean();
}
async function normalizeSeller(
  data: Record<string, unknown>,
  preview: boolean,
) {
  const { revision, logo } = data;
  if (
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  )
    throw new Problem("نسخه تنظیمات معتبر نیست.");
  const info = {} as Seller;
  for (const k of sellerKeys) {
    const raw = data[k];
    const v = typeof raw === "string" ? raw.trim() : "";
    const optional = k === "registration" || k === "economicCode";
    if (
      v.length > (k === "address" ? 600 : 120) ||
      (!preview && !optional && v.length < 2)
    )
      throw new Problem(sellerFields[k] + " را بررسی کنید.");
    if (k === "address" || k === "name") {
      info[k] = v || sellerFields[k];
      continue;
    }
    const value = v
      .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
      .replace(/[ -]/g, "");
    const pattern =
      k === "phone"
        ? /^\+?\d{7,15}$/
        : k === "postalCode"
          ? /^\d{10}$/
          : k === "nationalId"
            ? /^\d{10,11}$/
            : /^\d{0,24}$/;
    if (!preview && !pattern.test(value))
      throw new Problem(sellerFields[k] + " معتبر وارد کنید.");
    info[k] = value || (optional ? "" : "—");
  }
  info.logo = "";
  if (logo) {
    if (
      typeof logo !== "string" ||
      logo.length > 2800000 ||
      !/^data:image\/(png|jpeg|webp);base64,/.test(logo)
    )
      throw new Problem("لوگو باید تصویر PNG، JPEG یا WebP تا ۲ مگابایت باشد.");
    try {
      const img = sharp(Buffer.from(logo.split(",")[1], "base64"), {
        limitInputPixels: 16000000,
      });
      if (!["png", "jpeg", "webp"].includes((await img.metadata()).format))
        throw new Error();
      const png = await img
        .rotate()
        .resize(440, 220, { fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer();
      info.logo = "data:image/png;base64," + png.toString("base64");
    } catch {
      throw new Problem("فایل لوگو معتبر نیست.");
    }
  }
  return { ...info, revision };
}
export function previewSeller(data: Record<string, unknown>) {
  return normalizeSeller(data, true);
}
export async function saveSeller(data: Record<string, unknown>) {
  const info = await normalizeSeller(data, false);
  const { revision } = info;
  const conflict = () =>
    new Problem("تنظیمات تغییر کرده است. صفحه را تازه‌سازی کنید.", 409);
  try {
    const result = await Sellers.findOneAndUpdate(
      { _id: "invoice", revision },
      { $set: { ...info, revision: revision + 1 } },
      { upsert: revision === 0, new: true },
    ).lean();
    if (!result) throw conflict();
    return { ...info, revision: result.revision };
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw conflict();
    throw e;
  }
}
