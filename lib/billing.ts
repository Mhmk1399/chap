import { Problem } from "./http";
import type { Billing } from "./types";
export function parseBilling(raw: unknown, contact: string): Billing {
  if (raw === undefined)
    return { kind: "individual", official: false, name: contact };
  const b = raw as Record<string, unknown>;
  if (
    !b ||
    !["individual", "company"].includes(String(b.kind)) ||
    typeof b.kind !== "string" ||
    typeof b.official !== "boolean"
  )
    throw new Problem("نوع خریدار را مشخص کنید.");
  const company = b.kind === "company";
  function field(
    key: string,
    label: string,
    max: number,
    min = 1,
    numeric = false,
  ) {
    const value = typeof b[key] === "string" ? b[key].trim() : "";
    const normalized = numeric
      ? value.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
      : value;
    if (
      normalized.length < min ||
      normalized.length > max ||
      (numeric && !/^\d*$/.test(normalized))
    )
      throw new Problem(label + " معتبر وارد کنید.");
    return normalized;
  }
  const result: Billing = {
    kind: company ? "company" : "individual",
    official: b.official,
    name:
      company || b.official
        ? field("name", company ? "نام شرکت" : "نام خریدار", 120, 2)
        : contact,
  };
  if (!result.official) return result;
  return {
    ...result,
    nationalId: company
      ? field("nationalId", "شناسه ملی ۱۱ رقمی", 11, 11, true)
      : field("nationalId", "کد ملی ۱۰ رقمی", 10, 10, true),
    postalCode: field("postalCode", "کد پستی ۱۰ رقمی", 10, 10, true),
    address: field("address", "نشانی صورتحساب", 700, 5),
    ...(company
      ? {
          registration: field("registration", "شماره ثبت", 24, 0, true),
          economicCode: field("economicCode", "کد اقتصادی", 24, 0, true),
        }
      : {}),
  };
}
