export const defaultCopy = {
  title: "چاپ آنلاین،\nبه رنگ شما",
  description:
    "از کارت ویزیت تا بسته‌بندی، مشخصات چاپ را انتخاب کنید و همان لحظه قیمت بگیرید.",
  buttonText: "انتخاب محصول",
  buttonHref: "#catalog",
};
export type Slide = typeof defaultCopy & {
  id: string;
  href: string;
  alt: string;
};
export type Hero = { revision: number; slides: Slide[] };
export const initialHero: Hero = { revision: 0, slides: [] };
export const maxSlides = 10;
export const heroLimit = 5 * 1024 * 1024;
export const heroSrc = (id: string) =>
  "/api/hero?image=" + encodeURIComponent(id);
export function validHeroLink(link: string) {
  if (!link) return true;
  if (link.length > 2048 || /[\u0000-\u001f\\]/.test(link)) return false;
  if (link.startsWith("#")) return link.length > 1;
  if (link.startsWith("/")) return !link.startsWith("//");
  if (!/^https?:\/\//i.test(link)) return false;
  try {
    const u = new URL(link);
    return !!u.hostname && !u.username && !u.password;
  } catch {
    return false;
  }
}
