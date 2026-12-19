import type { Billing, Address } from "@/lib/types";
import { digits } from "@/app/account/shared";
import s from "./checkout.module.css";
export function BillingForm({
  value: b,
  set,
  contact,
  destination,
}: {
  value: Billing;
  set: (v: Billing) => void;
  contact: string;
  destination?: Address;
}) {
  const company = b.kind === "company";
  function field(
    key: Exclude<keyof Billing, "kind" | "official" | "address">,
    label: string,
    length: number,
    required = true,
  ) {
    const numeric = key !== "name";
    return (
      <label>
        {label}
        <input
          required={required}
          inputMode={numeric ? "numeric" : "text"}
          dir={numeric ? "ltr" : "rtl"}
          maxLength={length}
          value={b[key] ?? ""}
          onChange={(e) =>
            set({
              ...b,
              [key]: numeric ? digits(e.target.value) : e.target.value,
            })
          }
        />
      </label>
    );
  }
  return (
    <>
      <h2>مشخصات صورتحساب</h2>
      <div className={s.pair}>
        {(["individual", "company"] as const).map((kind) => (
          <label key={kind} className={s.choice}>
            <input
              type="radio"
              name="buyer"
              checked={kind === b.kind}
              onChange={() =>
                set({
                  ...b,
                  kind,
                  name: kind === "individual" ? contact : "",
                  nationalId: "",
                  registration: "",
                  economicCode: "",
                })
              }
            />
            {kind === "individual" ? "حقیقی" : "حقوقی"}
          </label>
        ))}
      </div>
      <label className={s.choice}>
        <input
          type="checkbox"
          checked={b.official}
          onChange={(e) =>
            set({
              ...b,
              official: e.target.checked,
              name: company ? b.name : b.name || contact,
            })
          }
        />
        <span>
          <b>درخواست فاکتور رسمی</b>
          <small>پس از صدور، فایل PDF از صفحه سفارش قابل دانلود است.</small>
        </span>
      </label>
      {(company || b.official) && (
        <div className={s.pair}>
          {field(
            "name",
            company ? "نام کامل شرکت" : "نام و نام خانوادگی خریدار",
            120,
          )}
          {b.official &&
            field(
              "nationalId",
              company ? "شناسه ملی (۱۱ رقم)" : "کد ملی (۱۰ رقم)",
              company ? 11 : 10,
            )}
          {company && b.official && (
            <>
              {field("registration", "شماره ثبت (اختیاری)", 24, false)}
              {field("economicCode", "کد اقتصادی (اختیاری)", 24, false)}
            </>
          )}
        </div>
      )}
      {b.official && (
        <>
          {destination?.street && (
            <button
              type="button"
              className={s.back}
              onClick={() =>
                set({
                  ...b,
                  address: destination.city + "، " + destination.street,
                  postalCode: destination.postalCode,
                })
              }
            >
              کپی نشانی و کد پستی تحویل
            </button>
          )}
          <div className={s.pair}>
            {field("postalCode", "کد پستی صورتحساب (۱۰ رقم)", 10)}
          </div>
          <label>
            نشانی کامل صورتحساب
            <textarea
              rows={2}
              required
              maxLength={700}
              value={b.address ?? ""}
              onChange={(e) => set({ ...b, address: e.target.value })}
            />
          </label>
        </>
      )}
    </>
  );
}
