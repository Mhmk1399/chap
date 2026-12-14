"use client";
import { useState } from "react";
import { fieldsFor } from "@/lib/variants";
import { fa, money } from "@/components/store";
import type { AdminProduct } from "@/lib/admin-types";

export function Prices({
  products,
  write,
  save,
}: {
  products: AdminProduct[];
  write: boolean;
  save: (data: object) => Promise<boolean>;
}) {
  const [slug, setSlug] = useState("");
  const product = products.find((p) => p.slug === slug) ?? products[0];
  const fields = product ? fieldsFor(product) : [];
  return (
    <div className="panel">
      <div className="bar">
        <h2>قیمت و زمان چاپ</h2>
        {product && (
          <select
            aria-label="انتخاب محصول"
            value={product.slug}
            onChange={(e) => setSlug(e.target.value)}
          >
            {products.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {!product ? (
        <p className="empty">محصولی یافت نشد.</p>
      ) : (
        <form
          key={product.slug + ":" + product.revision}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const read = (k: string) =>
              Number(
                String(data.get(k))
                  .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
                  .replace(/[٬,\s]/g, ""),
              );
            const variants = product.variants.map(({ sku }, i) => ({
              sku,
              price: read("price" + i),
              days: read("days" + i),
            }));
            save({
              action: "savePrices",
              slug: product.slug,
              revision: product.revision,
              variants,
            });
          }}
        >
          {product.variants.map((v, i) => (
            <div className="price-row" key={v.sku}>
              <div>
                <b>{fields.length ? "ترکیب " + fa(i + 1) : "محصول ساده"}</b>{" "}
                {v.active === false && <span className="pill">غیرفعال</span>}
                <small>
                  {fields
                    .map(({ name }) => name + " " + v.options[name])
                    .join("، ")}
                </small>
              </div>
              {write ? (
                <>
                  <label>
                    قیمت کل (تومان)
                    <input
                      inputMode="numeric"
                      name={"price" + i}
                      aria-label={"قیمت ردیف " + (i + 1)}
                      dir="ltr"
                      defaultValue={v.price}
                      required
                    />
                  </label>
                  <label>
                    روز کاری
                    <input
                      inputMode="numeric"
                      name={"days" + i}
                      aria-label={"روز کاری ردیف " + (i + 1)}
                      dir="ltr"
                      defaultValue={v.days}
                      required
                    />
                  </label>
                </>
              ) : (
                <>
                  <span>{money(v.price)}</span>
                  <span>{fa(v.days)} روز کاری</span>
                </>
              )}
            </div>
          ))}
          {write && (
            <div className="price-save">
              <button className="primary">ذخیره قیمت‌ها</button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
