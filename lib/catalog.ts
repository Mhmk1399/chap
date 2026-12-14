import type { Product, Variant } from "./types";

// Sample tariffs only. Each generated combination has an independent editable price.
function listing(
  slug: string,
  title: string,
  category: string,
  description: string,
  base: number,
  days: number,
  choices: Record<string, string[]>,
): Product {
  let variants: Variant[] = [{ sku: slug, options: {}, price: base, days }];
  for (const [label, values] of Object.entries(choices)) {
    variants = variants.flatMap((v) =>
      values.map((value, i) => ({
        ...v,
        sku: v.sku + "-" + i,
        options: { ...v.options, [label]: value },
        price:
          Math.round(
            (v.price * (1 + i * (label === "تیراژ" ? 0.75 : 0.25))) / 1000,
          ) * 1000,
      })),
    );
  }
  return { slug, title, category, description, variants };
}
export const catalog = [
  listing(
    "card",
    "کارت ویزیت",
    "کارت ویزیت",
    "کارت ۸٫۵ در ۵٫۵ سانتی‌متر با روکش انتخابی.",
    355000,
    2,
    {
      روکش: ["مات", "براق"],
      برش: ["ساده", "دورگرد"],
      وجه: ["یک‌رو", "دورو"],
      تیراژ: ["۵۰۰ عدد", "۱۰۰۰ عدد"],
    },
  ),
  listing(
    "label",
    "لیبل و استیکر",
    "بسته‌بندی",
    "لیبل پشت‌چسب‌دار ۵ سانتی‌متری برای بسته‌بندی.",
    240000,
    3,
    {
      جنس: ["کاغذی", "پی‌وی‌سی"],
      شکل: ["مربع", "دایره"],
      تیراژ: ["۲۵۰ عدد", "۵۰۰ عدد"],
    },
  ),
  listing(
    "flyer",
    "تراکت",
    "تبلیغات",
    "چاپ رنگی روی کاغذ گلاسه ۱۳۵ گرم.",
    480000,
    2,
    {
      اندازه: ["A6", "A5"],
      وجه: ["یک‌رو", "دورو"],
      تیراژ: ["۱۰۰۰ عدد", "۲۰۰۰ عدد"],
    },
  ),
  listing(
    "banner",
    "بنر",
    "تبلیغات",
    "چاپ بنر برای نمایشگاه و فضای باز.",
    180000,
    1,
    {
      ابعاد: ["۱ × ۱ متر", "۱ × ۱٫۵ متر"],
      پانچ: ["بدون پانچ", "چهار گوشه"],
      تیراژ: ["۱ عدد", "۲ عدد"],
    },
  ),
  listing(
    "letterhead",
    "سربرگ",
    "اداری",
    "سربرگ رنگی برای مکاتبات رسمی.",
    390000,
    3,
    {
      اندازه: ["A5", "A4"],
      کاغذ: ["۸۰ گرم", "۱۰۰ گرم"],
      تیراژ: ["۵۰۰ عدد", "۱۰۰۰ عدد"],
    },
  ),
  listing(
    "box",
    "جعبه",
    "بسته‌بندی",
    "جعبه مقوایی محصول با چاپ رنگی.",
    980000,
    5,
    {
      ابعاد: ["۱۰ × ۱۰ × ۵", "۱۵ × ۱۵ × ۵"],
      روکش: ["بدون روکش", "مات"],
      تیراژ: ["۱۰۰ عدد", "۲۰۰ عدد"],
    },
  ),
];
