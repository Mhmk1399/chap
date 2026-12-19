import { InvoicePreview } from "./invoice-preview";
import styles from "./seller.module.css";
import { useEffect, useState } from "react";
import { sellerFields, sellerKeys, type Seller } from "@/lib/seller-fields";
import s from "./shipping.module.css";
async function request(data?: Seller) {
  const res = await fetch(
    "/api/admin/seller",
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body.seller ?? { revision: 0, logo: "" };
}
export function SellerEditor() {
  const [data, set] = useState<Seller>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [saved, done] = useState(false);
  useEffect(() => {
    request()
      .then(set)
      .catch((e) => fail(e.message));
  }, []);
  if (!data)
    return <div className="panel">{error || "در حال دریافت تنظیمات…"}</div>;
  function change(patch: Partial<Seller>) {
    done(false);
    fail("");
    set((prev) => ({ ...prev!, ...patch }));
  }
  return (
    <div className={styles.layout}>
      <form
        className={"panel " + s.editor}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          wait(true);
          fail("");
          done(false);
          try {
            set(await request(data));
            done(true);
          } catch (e) {
            fail(e instanceof Error ? e.message : "ذخیره انجام نشد.");
          } finally {
            wait(false);
          }
        }}
      >
        <h2>مشخصات فروشنده</h2>
        <p>
          برای سفارش‌هایی که درخواست فاکتور رسمی دارند، پس از تأیید پرداخت
          آنلاین فایل PDF ساخته می‌شود. تغییرات فقط روی فاکتورهایی که از این پس
          صادر می‌شوند اثر دارد.
        </p>
        <fieldset disabled={busy}>
          <div
            className={s.fields}
            style={{
              gridTemplateColumns:
                "repeat(auto-fit,minmax(min(100%,260px),1fr))",
            }}
          >
            {sellerKeys.map((k) => {
              const optional = k === "economicCode" || k === "registration";
              const number = k !== "name" && k !== "address";
              return (
                <label
                  key={k}
                  style={k === "address" ? { gridColumn: "1 / -1" } : {}}
                >
                  {sellerFields[k]}
                  {optional ? " (اختیاری)" : ""}
                  <input
                    dir={number ? "ltr" : "rtl"}
                    inputMode={number ? "tel" : "text"}
                    required={!optional}
                    maxLength={k === "address" ? 600 : 120}
                    value={data[k] ?? ""}
                    onChange={(e) => change({ [k]: e.target.value })}
                  />
                </label>
              );
            })}
          </div>
          <div className={s.row}>
            <h3>لوگوی فاکتور</h3>
            <p>PNG، JPEG یا WebP تا ۲ مگابایت</p>
            <div className="bar">
              {data.logo && (
                <>
                  <img
                    src={data.logo}
                    style={{ maxWidth: "100%", objectFit: "contain" }}
                    width={160}
                    height={80}
                    alt="لوگوی فروشنده"
                  />
                  <button type="button" onClick={() => change({ logo: "" })}>
                    حذف لوگو
                  </button>
                </>
              )}
              <input
                type="file"
                aria-label="انتخاب لوگو"
                style={{ maxWidth: "100%" }}
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  done(false);
                  if (
                    file.size > 2097152 ||
                    !["image/png", "image/jpeg", "image/webp"].includes(
                      file.type,
                    )
                  )
                    return fail("یک تصویر معتبر تا ۲ مگابایت انتخاب کنید.");
                  const reader = new FileReader();
                  wait(true);
                  reader.onload = () => change({ logo: String(reader.result) });
                  reader.onerror = () => fail("خواندن فایل ممکن نشد.");
                  reader.onloadend = () => wait(false);
                  reader.readAsDataURL(file);
                }}
              />
            </div>
          </div>
          <div className={s.foot}>
            {error && <p role="alert">{error}</p>}
            {saved && <p role="status">تنظیمات فاکتور ذخیره شد.</p>}
            <button type="submit" className="primary">
              ذخیره تنظیمات فاکتور
            </button>
          </div>
        </fieldset>
      </form>
      <InvoicePreview seller={data} />
    </div>
  );
}
