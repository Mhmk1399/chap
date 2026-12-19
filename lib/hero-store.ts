import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { Heroes } from "@/models/hero";
import {
  validHeroLink,
  defaultCopy,
  heroLimit,
  initialHero,
  maxSlides,
  type Hero,
  type Slide,
} from "./hero";
import { Problem } from "./http";
export async function readHero(): Promise<Hero> {
  const record = await Heroes.findById(
    "home",
    "revision slides image alt href",
  ).lean();
  if (!record) return initialHero;
  const { revision, slides, image, alt, href } = record;
  return {
    revision,
    slides:
      slides?.map((slide) => ({ ...defaultCopy, ...slide })) ??
      (image
        ? [
            {
              ...defaultCopy,
              id: String(revision),
              href: href ?? "",
              alt: alt ?? "",
            },
          ]
        : []),
  };
}
export async function readPoster(id: string) {
  if (/^\d+$/.test(id)) {
    const old = await Heroes.findOne({
      _id: "home",
      revision: Number(id),
      image: true,
    }).select("+poster");
    if (old?.poster) return Buffer.from(old.poster);
  } else if (!/^[a-f0-9-]{36}$/.test(id)) return;
  const row = await Heroes.collection.findOne(
    { "slides.id": id },
    { projection: { ["files." + id]: 1 } },
  );
  const bytes = row?.files?.[id];
  return bytes ? Buffer.from(bytes.buffer) : undefined;
}
async function encode(file: File) {
  if (file.size > heroLimit)
    throw new Problem("حداکثر حجم پوستر ۵ مگابایت است.", 413);
  try {
    const img = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 24000000,
    });
    if (!["jpeg", "png", "webp"].includes((await img.metadata()).format))
      throw new Error();
    return await img
      .rotate()
      .resize(1800, 1500, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 90 })
      .toBuffer();
  } catch {
    throw new Problem("تصویر معتبر PNG، JPG یا WebP انتخاب کنید.");
  }
}

export async function saveHero(form: FormData) {
  const revision = Number(form.get("revision"));
  if (!form.has("revision") || !Number.isSafeInteger(revision) || revision < 0)
    throw new Problem("نسخه نامعتبر است.");
  const conflict = () =>
    new Problem("اسلایدر تغییر کرده است. صفحه را تازه‌سازی کنید.", 409);
  const current = await readHero();
  if (current.revision !== revision) throw conflict();
  let draft: unknown;
  try {
    draft = JSON.parse(String(form.get("slides")));
  } catch {
    throw new Problem("فهرست اسلایدها معتبر نیست.");
  }
  if (!Array.isArray(draft) || draft.length > maxSlides)
    throw new Problem("حداکثر ۱۰ پوستر انتخاب کنید.");
  const slides: Slide[] = [];
  const files = new Map<string, Buffer>();
  const old = await Heroes.findById("home").select("+poster +files");
  if ((old?.revision ?? 0) !== revision) throw conflict();
  let size = 0;
  for (const [i, item] of draft.entries()) {
    if (
      !item ||
      typeof item.href !== "string" ||
      typeof item.alt !== "string" ||
      typeof item.id !== "string"
    )
      throw new Problem("مشخصات پوستر نامعتبر است.");
    const href = item.href.trim(),
      alt = item.alt.trim();
    if (!validHeroLink(href) || alt.length > 160)
      throw new Problem("لینک یا توضیح پوستر " + (i + 1) + " معتبر نیست.");
    const previous =
      current.slides.find((s) => s.id === item.id) ?? defaultCopy;
    function field(key: keyof typeof defaultCopy, max: number) {
      const value = item[key] === undefined ? previous[key] : item[key];
      if (typeof value !== "string" || value.trim().length > max)
        throw new Problem("متن اسلاید " + (i + 1) + " معتبر نیست.");
      return value.trim();
    }
    const title = field("title", 90),
      description = field("description", 300),
      buttonText = field("buttonText", 50),
      buttonHref = field("buttonHref", 2048);
    if (
      !title ||
      !validHeroLink(buttonHref) ||
      Boolean(buttonText) !== Boolean(buttonHref)
    )
      throw new Problem(
        "عنوان، متن و لینک دکمه اسلاید " + (i + 1) + " را بررسی کنید.",
      );
    const file = form.get("file" + i);
    const id = file instanceof File ? randomUUID() : item.id;
    const bytes =
      file instanceof File
        ? await encode(file)
        : current.slides.some((s) => s.id === id)
          ? (old?.files?.get(id) ?? old?.poster)
          : undefined;
    if (!bytes || files.has(id))
      throw new Problem("تصویر پوستر موجود نیست یا تکراری است.");
    size += bytes.length;
    if (size > 15 * 1024 * 1024)
      throw new Problem(
        "مجموع تصاویر پس از فشرده‌سازی بیش از ۱۵ مگابایت است. تصاویر کوچک‌تری انتخاب کنید.",
        413,
      );
    files.set(id, bytes);
    slides.push({ id, href, alt, title, description, buttonText, buttonHref });
  }
  const next = { revision: revision + 1, slides };
  try {
    const saved = await Heroes.updateOne(
      { _id: "home", revision },
      {
        $set: { ...next, files },
        $unset: { poster: 1, image: 1, href: 1, alt: 1 },
      },
      { upsert: revision === 0 },
    );
    if (!saved.modifiedCount && !saved.upsertedCount) throw conflict();
    return next;
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw conflict();
    throw e;
  }
}
