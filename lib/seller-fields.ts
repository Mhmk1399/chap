export const sellerFields = {
  name: "نام فروشنده یا شرکت",
  nationalId: "کد ملی یا شناسه ملی",
  economicCode: "کد اقتصادی",
  registration: "شماره ثبت",
  phone: "تلفن",
  postalCode: "کد پستی",
  address: "نشانی کامل",
};
export type Seller = Record<keyof typeof sellerFields, string> & {
  logo: string;
  revision: number;
};
export const sellerKeys = Object.keys(
  sellerFields,
) as (keyof typeof sellerFields)[];
