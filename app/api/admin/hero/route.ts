import { endpoint, Problem } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { forbidden } from "@/lib/access";
import { saveHero } from "@/lib/hero-store";
import { heroLimit, maxSlides } from "@/lib/hero";
export function POST(req: Request) {
  return endpoint(async () => {
    if ((await requireAdmin()).permissions.hero !== "write") forbidden();
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    if (req.headers.get("x-hero-editor") !== "1") forbidden();
    if (
      Number(req.headers.get("content-length")) >
      heroLimit * maxSlides + 131072
    )
      throw new Problem("حداکثر حجم فایل‌ها ۵۰ مگابایت است.", 413);
    const data = await req.formData().catch(() => null);
    if (!data) throw new Problem("اطلاعات پوستر معتبر نیست.");
    return saveHero(data);
  });
}
