"use client";
import { useState } from "react";
import { forCalculation } from "@/lib/product-runs";
import { fieldsFor } from "@/lib/variants";
import { money, fa } from "@/components/store";
import type { AdminProduct } from "@/lib/admin-types";
import { PriceEditor, quote, usePricing } from "./price-editor";
import { Rates, draft, variant } from "./product-rates";
import "./product-form.css";

type Props = { write: boolean; save: (data: object) => Promise<boolean> };
export function Prices({
  products,
  write,
  save,
}: Props & { products: AdminProduct[] }) {
  const [slug, setSlug] = useState("");
  const product = products.find((p) => p.slug === slug) ?? products[0];
  return (
    <>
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
        {!product && <p className="empty">محصولی یافت نشد.</p>}
      </div>
      {product && (
        <PriceForm
          key={product.slug + ":" + product.revision + ":" + write}
          product={forCalculation(product)}
          save={save}
          write={write}
        />
      )}
    </>
  );
}

function PriceForm({
  product,
  write,
  save,
}: Props & { product: AdminProduct }) {
  const fields = fieldsFor(product);
  const settings = usePricing(product.pricing);
  const [rows, setRows] = useState(() => product.variants.map(draft));
  const [error, setError] = useState("");
  const preview = quote(settings, fields, rows);
  return (
    <form
      className="builder"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!write) return;
        if (preview.error) return setError(preview.error);
        const variants = preview.rows.map(variant);
        const bad = variants.findIndex(
          (v) =>
            !Number.isSafeInteger(v.price) ||
            v.price < (v.active ? 1 : 0) ||
            v.price > 1e12 ||
            !Number.isSafeInteger(v.days) ||
            v.days < 1 ||
            v.days > 365,
        );
        if (bad >= 0)
          return setError(
            "قیمت یا روز کاری ردیف " + fa(bad + 1) + " معتبر نیست.",
          );
        setError("");
        await save({
          action: "savePrices",
          slug: product.slug,
          revision: product.revision,
          pricing: preview.pricing,
          variants: variants.map(({ sku, price, days }) => ({
            sku,
            price,
            days,
          })),
        });
      }}
    >
      <PriceEditor
        slug={product.slug}
        settings={settings}
        fields={fields}
        result={preview}
        readOnly={!write}
        onMode={(next) => {
          if (!next)
            setRows(
              preview.rows.map((r, i) => ({
                ...r,
                price: r.price || rows[i].price,
              })),
            );
          settings.setFormula(next);
          setError("");
        }}
      />
      {write ? (
        <>
          <Rates
            key={String(settings.formula)}
            formula={settings.formula}
            lockStatus
            fields={fields}
            rows={preview.rows}
            setRows={(next) => {
              setRows(
                next.map((r, i) =>
                  settings.formula ? { ...r, price: rows[i].price } : r,
                ),
              );
              setError("");
            }}
          />
          <div className="panel save-product">
            <button className="primary">ذخیره قیمت‌ها</button>
            {error && <div role="alert">{error}</div>}
          </div>
        </>
      ) : (
        <div className="panel">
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
              <span>{money(v.price)}</span>
              <span>{fa(v.days)} روز کاری</span>
            </div>
          ))}
        </div>
      )}
    </form>
  );
}
