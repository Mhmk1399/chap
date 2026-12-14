"use client";
import { ProductImages } from "./product-images";
import { useState } from "react";
import {
  ArrowRight,
  Plus,
  ChevronDown,
  ChevronUp,
  Trash2,
  Grid2x2,
  Eye,
} from "lucide-react";
import type { AdminProduct, Category } from "@/lib/admin-types";
import type { OptionField, Variant } from "@/lib/types";
import {
  fieldsFor,
  generateVariants,
  validateFields,
  combinationCount,
  signature,
} from "@/lib/variants";
import { fa } from "@/components/store";
import { Rates, draft, variant, type Rate } from "./product-rates";
import "./product-form.css";

type Props = {
  mode: "all" | "metadata" | "view";
  showPrice: boolean;
  initial: AdminProduct;
  categories: Category[];
  onBack: () => void;
  addCategory: () => void;
  onSave: (product: AdminProduct) => Promise<void>;
};
type Field = OptionField & { raw: string };
const fieldDraft = (f: OptionField): Field => ({
  ...f,
  raw: f.values.join("، "),
});
const example: OptionField[] = [
  {
    name: "روکش",
    values: ["مات", "براق"],
    display: "buttons",
    hint: "نوع روکش کارت را انتخاب کنید.",
  },
  { name: "برش", values: ["ساده", "دورگرد"], display: "buttons", hint: "" },
  {
    name: "تیراژ",
    values: ["۵۰۰ عدد", "۱۰۰۰ عدد", "۲۰۰۰ عدد"],
    display: "select",
    hint: "",
  },
];
const shape = (fields: OptionField[]) =>
  JSON.stringify(fields.map((f) => [f.name.trim(), f.values]));
const plain = (fields: Field[]) =>
  fields.map(({ name, values, display, hint }) => ({
    name,
    values,
    display,
    hint,
  }));
const labelError = (e: unknown) =>
  e instanceof Error ? e.message : "مشخصات ترکیب‌ها را بررسی کنید.";
const sig = (row: Variant) => signature(row.options);

export function ProductForm({
  mode,
  showPrice,
  initial,
  categories,
  onBack,
  addCategory,
  onSave,
}: Props) {
  const [images, setImages] = useState(initial.images ?? []);
  const [uploading, setUploading] = useState(false);
  const [fields, setFields] = useState<Field[]>(() =>
    fieldsFor(initial).map(fieldDraft),
  );
  const [source, setSource] = useState(() => shape(fields));
  const [rows, setRows] = useState<Rate[]>(() =>
    (initial.variants.length ? initial.variants : generateVariants([], [])).map(
      draft,
    ),
  );
  const [error, setError] = useState("");
  const [buildError, setBuildError] = useState("");
  const [batch, setBatch] = useState(0);
  const creating = initial.revision === undefined;
  const count = combinationCount(fields);
  const dirty = shape(fields) !== source;
  function update(next: Field[]) {
    setFields(next);
    setBuildError("");
    setError("");
  }
  function modify(i: number, patch: Partial<Field>) {
    update(fields.map((f, j) => (i === j ? { ...f, ...patch } : f)));
  }
  function move(i: number, j: number) {
    const next = fields.slice();
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  }
  function generate() {
    try {
      const next = generateVariants(plain(fields), rows.map(variant));
      const previous = new Map(rows.map((r) => [sig(variant(r)), r]));
      const rebuilt = next.map((v) => {
        const key = sig(v);
        const old = previous.get(key);
        previous.delete(key);
        return old ? { ...old, options: v.options } : draft(v);
      });
      const lost = [...previous.values()].filter(
        (r) => r.sku || r.price || r.days !== "1" || !r.active,
      ).length;
      if (
        lost &&
        !confirm(
          "با ساخت ترکیب‌ها، " +
            fa(lost) +
            " ردیف قبلی و قیمت‌های آن‌ها کنار گذاشته می‌شود. ادامه می‌دهید؟",
        )
      )
        return;
      setRows(rebuilt);
      setSource(shape(fields));
      setBuildError("");
      setError("");
      setBatch(batch + 1);
    } catch (e) {
      setBuildError(labelError(e));
    }
  }
  if (!categories.length)
    return (
      <div className="panel">
        <p>برای ساخت محصول یک دسته‌بندی لازم است.</p>
        <button className="primary" onClick={addCategory}>
          ساخت دسته‌بندی
        </button>
      </div>
    );
  return (
    <form
      className="builder"
      onSubmit={async (e) => {
        e.preventDefault();
        if (mode === "view" || uploading) return;
        const data = new FormData(e.currentTarget);
        const read = (k: string) => String(data.get(k) ?? "").trim();
        const product = {
          ...initial,
          images,
          title: read("title"),
          category: read("category"),
          active: data.has("active"),
          description: read("description"),
        };
        if (mode === "metadata") return onSave(product);
        try {
          const clean = validateFields(plain(fields));
          if (dirty)
            return setError(
              "برای ثبت تغییرات ویژگی‌ها، ابتدا ترکیب‌ها را بسازید.",
            );
          const variants = rows.map(variant);
          const invalid = variants.findIndex(
            (v) =>
              !Number.isSafeInteger(v.price) ||
              v.price < (v.active ? 1 : 0) ||
              v.price > 1e12 ||
              !Number.isSafeInteger(v.days) ||
              v.days < 1 ||
              v.days > 365,
          );
          if (invalid >= 0)
            return setError(
              "ردیف " +
                fa(invalid + 1) +
                " را بررسی کنید. قیمت ترکیب فعال باید مثبت و زمان چاپ ۱ تا ۳۶۵ روز باشد.",
            );
          if (product.active && !variants.some((v) => v.active))
            return setError("برای نمایش محصول، دست‌کم یک ترکیب را فعال کنید.");
          setError("");
          await onSave({
            ...product,
            slug: read("slug"),
            fields: clean,
            variants,
          });
        } catch (e) {
          setError(labelError(e));
        }
      }}
    >
      <div className="panel">
        <div className="bar">
          <h2>
            <i>۱</i>مشخصات محصول
          </h2>
          <button type="button" onClick={onBack}>
            <ArrowRight />
            بازگشت
          </button>
        </div>
        <fieldset disabled={mode === "view"}>
          <div className="form-grid">
            <label>
              نام محصول
              <input name="title" defaultValue={initial.title} required />
            </label>
            <label>
              نشانی محصول (حروف انگلیسی کوچک، عدد یا خط تیره)
              <input
                name="slug"
                dir="ltr"
                defaultValue={initial.slug}
                required
                readOnly={!creating}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                placeholder="business-card"
              />
            </label>
            <label>
              دسته‌بندی
              <select name="category" defaultValue={initial.category} required>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="actions">
              <input
                type="checkbox"
                name="active"
                defaultChecked={initial.active}
              />
              نمایش در فروشگاه
            </label>
          </div>
          <label>
            توضیحات
            <textarea
              name="description"
              rows={2}
              defaultValue={initial.description}
              required
            />
          </label>
        </fieldset>
        <ProductImages
          images={images}
          onChange={setImages}
          onBusy={setUploading}
          readOnly={mode === "view"}
        />
      </div>
      {mode !== "all" ? (
        <div className="panel">
          <h2>ترکیب‌های محصول</h2>
          {initial.variants.map((v) => (
            <div key={v.sku} className="row">
              <span>
                {Object.entries(v.options)
                  .map(([k, val]) => k + " " + val)
                  .join("، ") || "محصول ساده"}
                {v.active === false ? " (غیرفعال)" : ""}
              </span>
              {showPrice && <b>{v.price.toLocaleString("fa-IR")} تومان</b>}
              {showPrice && (
                <span>{v.days.toLocaleString("fa-IR")} روز کاری</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="panel">
            <div className="bar">
              <h2>
                <i>۲</i>ویژگی‌ها و گزینه‌ها
              </h2>
              <div className="actions">
                {!fields.length && (
                  <button
                    type="button"
                    className="plain"
                    onClick={() => update(example.map(fieldDraft))}
                  >
                    نمونه کارت ویزیت
                  </button>
                )}
                <button
                  type="button"
                  className="primary"
                  disabled={fields.length >= 20}
                  onClick={() =>
                    update([
                      ...fields,
                      fieldDraft({
                        name: "",
                        values: [],
                        display: "buttons",
                        hint: "",
                      }),
                    ])
                  }
                >
                  <Plus />
                  افزودن ویژگی
                </button>
              </div>
            </div>
            {!fields.length ? (
              <p className="simple-note">
                محصول ساده یک قیمت دارد. برای فروش در چند حالت، ویژگی‌هایی مثل
                جنس، ابعاد یا تیراژ اضافه کنید.
              </p>
            ) : (
              <p>
                مقدارهای هر ویژگی را با ویرگول یا خط جدید جدا کنید. ترتیب
                ویژگی‌ها در فروشگاه هم همین است.
              </p>
            )}
            {fields.map((f, i) => (
              <div className="definition" key={i}>
                <div className="field-actions">
                  <b>ویژگی {fa(i + 1)}</b>
                  <button
                    type="button"
                    title="انتقال به بالا"
                    aria-label={"بالا بردن ویژگی " + (i + 1)}
                    disabled={!i}
                    onClick={() => move(i, i - 1)}
                  >
                    <ChevronUp />
                  </button>
                  <button
                    type="button"
                    title="انتقال به پایین"
                    aria-label={"پایین بردن ویژگی " + (i + 1)}
                    disabled={i === fields.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ChevronDown />
                  </button>
                  <button
                    type="button"
                    aria-label={"حذف ویژگی " + (f.name || i + 1)}
                    onClick={() => update(fields.filter((_, idx) => idx !== i))}
                  >
                    <Trash2 />
                  </button>
                </div>
                <div className="field-items">
                  <label>
                    نام ویژگی
                    <input
                      aria-label={"نام ویژگی " + (i + 1)}
                      value={f.name}
                      placeholder="مثلاً جنس"
                      maxLength={60}
                      onChange={(e) => modify(i, { name: e.target.value })}
                    />
                  </label>
                  <label>
                    نوع نمایش
                    <select
                      aria-label={"نمایش ویژگی " + (i + 1)}
                      value={f.display}
                      onChange={(e) =>
                        modify(i, {
                          display: e.target.value as OptionField["display"],
                        })
                      }
                    >
                      <option value="buttons">دکمه‌ای</option>
                      <option value="select">فهرست کشویی</option>
                    </select>
                  </label>
                  <label>
                    راهنمای مشتری (اختیاری)
                    <input
                      maxLength={300}
                      value={f.hint}
                      placeholder="توضیح کوتاه برای انتخاب"
                      onChange={(e) => modify(i, { hint: e.target.value })}
                    />
                  </label>
                </div>
                <label>
                  مقدارها · {fa(f.values.length)} گزینه
                  <textarea
                    rows={2}
                    aria-label={"مقدارهای ویژگی " + (i + 1)}
                    value={f.raw}
                    placeholder="گلاسه، کتان، کرافت"
                    onChange={(e) =>
                      modify(i, {
                        raw: e.target.value,
                        values: e.target.value
                          .split(/[،,\n]/)
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </label>
              </div>
            ))}
            {fields.length > 0 && (
              <div className="field-preview">
                <strong>
                  <Eye /> پیش‌نمایش گزینه‌ها
                </strong>
                {fields.map((f, i) => (
                  <div key={i}>
                    <b>{f.name || "ویژگی " + fa(i + 1)}</b>
                    <small>{f.hint}</small>
                    {f.display === "select" ? (
                      <select aria-label={"پیش‌نمایش " + f.name}>
                        {f.values.map((v, n) => (
                          <option key={n}>{v}</option>
                        ))}
                      </select>
                    ) : (
                      <div className="preview-options">
                        {f.values.map((v, n) => (
                          <span key={n}>{v}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {(fields.length > 0 || dirty || rows.length > 1) && (
              <div className="bar generate">
                <strong aria-live="polite">
                  {count > 2000 ? "بیش از ۲٬۰۰۰" : fa(count)} ترکیب ممکن
                </strong>
                <button type="button" className="primary" onClick={generate}>
                  <Grid2x2 />
                  ساخت ترکیب‌ها
                </button>
              </div>
            )}
            {buildError ? (
              <p role="alert">{buildError}</p>
            ) : (
              dirty && (
                <small>
                  پس از ساخت، قیمت ترکیب‌های یکسان حفظ می‌شود. قیمت ترکیب‌های
                  جدید را در مرحله بعد وارد کنید.
                </small>
              )
            )}
          </div>
          {!dirty && (
            <Rates
              key={batch}
              rows={rows}
              setRows={(r) => {
                setRows(r);
                setError("");
              }}
              fields={fields}
            />
          )}
        </>
      )}
      {mode !== "view" && (
        <div className="panel save-product">
          <div className="actions">
            <button
              type="submit"
              className="primary"
              disabled={dirty || uploading}
            >
              ذخیره محصول
            </button>
            <button type="button" onClick={onBack}>
              انصراف
            </button>
          </div>
          {uploading ? (
            <small>تا پایان بارگذاری عکس‌ها صبر کنید.</small>
          ) : error ? (
            <div role="alert">{error}</div>
          ) : (
            dirty && <small>ابتدا ترکیب‌ها را بسازید.</small>
          )}
        </div>
      )}
    </form>
  );
}
