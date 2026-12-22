"use client";
import { ProductionEditor } from "./production";
import { JourneyEditor } from "./journey-editor";
import { quantityField } from "@/lib/print-quantity";
import { forCalculation, forStorage } from "@/lib/product-runs";
import { PrintRuns } from "./print-runs";
import { OptionList } from "./option-list";
import { ProductImages } from "./product-images";
import { PriceEditor, quote, usePricing } from "./price-editor";
import { useLayoutEffect, useRef, useState } from "react";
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
  MAX_FIELDS,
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
  smsReady?: boolean;
  mode: "all" | "metadata" | "view";
  showPrice: boolean;
  initial: AdminProduct;
  categories: Category[];
  onBack: () => void;
  addCategory: () => void;
  onSave: (product: AdminProduct) => Promise<void>;
};
let fieldKey = 0;
type Field = OptionField & { key: number };
const fieldDraft = (f: OptionField): Field => ({
  ...f,
  key: ++fieldKey,
});
const example: OptionField[] = [
  {
    name: "روکش",
    values: ["بدون روکش", "مات", "براق"],
    display: "buttons",
    hint: "نوع روکش کارت را انتخاب کنید.",
  },
  { name: "برش", values: ["ساده", "دورگرد"], display: "buttons", hint: "" },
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
  smsReady,
  mode,
  showPrice,
  initial: stored,
  categories,
  onBack,
  addCategory,
  onSave,
}: Props) {
  const initial = forCalculation(stored);
  const [steps, setSteps] = useState(initial.steps ?? []);
  const [tab, chooseTab] = useState("main");
  const [productionSteps, setProduction] = useState(
    initial.productionSteps ?? [],
  );
  const [images, setImages] = useState(initial.images ?? []);
  const [uploading, setUploading] = useState(false);
  const savedFields = fieldsFor(initial);
  const legacyRun = quantityField(savedFields);
  const [runs, setRuns] = useState<string[]>(() => legacyRun?.values ?? []);
  const [options, setFields] = useState<Field[]>(() =>
    savedFields.filter((f) => f !== legacyRun).map(fieldDraft),
  );
  const quantity: Field | undefined = runs.length
    ? {
        name: legacyRun?.name ?? "تیراژ",
        values: runs,
        display: "select",
        hint: legacyRun?.hint ?? "",
        key: -1,
      }
    : undefined;
  const combine = (list: Field[]) => {
    if (!quantity) return list;
    const dimensions = [...list];
    dimensions.splice(
      legacyRun ? savedFields.indexOf(legacyRun) : list.length,
      0,
      quantity,
    );
    return dimensions;
  };
  const fields = combine(options);
  const reserved = quantityField(options);
  const [pendingRun, setPendingRun] = useState(false);

  const lastName = useRef<HTMLInputElement>(null);
  const focusNewField = useRef(false);
  useLayoutEffect(() => {
    if (!focusNewField.current) return;
    focusNewField.current = false;
    const input = lastName.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    input.closest(".definition")?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [options.length]);
  const [source, setSource] = useState(() => shape(fields));
  const [rows, setRows] = useState<Rate[]>(() =>
    (initial.variants.length ? initial.variants : generateVariants([], [])).map(
      draft,
    ),
  );
  const [savedShape, setSavedShape] = useState(() =>
    initial.variants.length
      ? initial.variants.map((v) => signature(v.options))
      : ["[]"],
  );
  const [error, setError] = useState("");
  const [buildError, setBuildError] = useState("");
  const [batch, setBatch] = useState(0);
  const creating = initial.revision === undefined;

  const count = combinationCount(fields);
  const settings = usePricing(initial.pricing, creating);
  const formula = mode === "all" && settings.formula;
  const changed = shape(fields) !== source;
  const dirty = changed && !formula;

  let autoError = "";
  let displayRows = rows;
  let cleanFields: OptionField[] = [];
  if (formula) {
    try {
      if (reserved)
        throw new Error("تیراژ را در بخش تیراژ و قیمت پایه وارد کنید.");
      cleanFields = validateFields(plain(fields));
      const cached = new Map(rows.map((r) => [signature(r.options), r]));
      if (!changed) {
        displayRows = savedShape.map((k) => cached.get(k)!);
      } else {
        const all = generateVariants(cleanFields);
        // An absent legacy combination is not a request to activate it.
        displayRows = all.map((v) => {
          const retained = cached.get(signature(v.options));
          if (retained) return { ...retained, options: v.options };
          const existed =
            initial.variants.length &&
            savedFields.length === cleanFields.length &&
            savedFields.every((f) => f.values.includes(v.options[f.name]));
          return draft(existed ? { ...v, active: false } : v);
        });
      }
    } catch (e) {
      autoError = labelError(e);
      displayRows = [];
    }
  }
  const preview = quote(settings, cleanFields, displayRows);
  function switchMode(next: boolean) {
    if (!next && autoError) {
      // Ignore transient combinations when switching out of an incomplete field.
      const saved = new Set(savedShape);
      setRows(rows.filter((r) => saved.has(signature(r.options))));
    } else if (!next) {
      const retained = new Map(
        rows.map((r) => [signature(r.options), r.price]),
      );
      setRows(
        preview.rows.map((r) => ({
          ...r,
          price: r.price || retained.get(signature(r.options)) || "",
        })),
      );
      setSource(shape(fields));
      setSavedShape(preview.rows.map((r) => signature(r.options)));
    }
    settings.setFormula(next);
    setBatch(batch + 1);
    setBuildError("");
    setError("");
  }
  function changeRates(next: Rate[]) {
    if (!formula) setRows(next);
    else {
      const cached = new Map(rows.map((r) => [signature(r.options), r]));
      for (const r of next) {
        const key = signature(r.options);
        cached.set(key, { ...r, price: cached.get(key)?.price ?? "" });
      }
      setRows([...cached.values()]);
    }
    setError("");
  }
  function update(next: Field[]) {
    setFields(next);
    setBuildError("");
    setError("");
  }
  function addField() {
    if (options.length >= MAX_FIELDS) return;
    focusNewField.current = true;
    update([
      ...options,
      fieldDraft({ name: "", values: [], display: "buttons", hint: "" }),
    ]);
  }
  function modify(i: number, patch: Partial<Field>) {
    update(options.map((f, j) => (i === j ? { ...f, ...patch } : f)));
  }
  function changeOptions(
    index: number,
    values: string[],
    rename?: { from: string; to: string },
  ) {
    const field = options[index].name.trim();
    const next = options.map((f, i) => (i === index ? { ...f, values } : f));
    if (
      rename &&
      field &&
      options.filter((f) => f.name.trim() === field).length === 1
    ) {
      const { from, to } = rename;
      settings.renameValue(field, from, to, false);
      const keys = new Map<string, string>();
      const retained = rows
        .filter((row) => row.options[field] !== to)
        .map((row) => {
          if (row.options[field] !== from) return row;
          const options = { ...row.options, [field]: to };
          keys.set(signature(row.options), signature(options));
          return { ...row, options };
        });
      setRows(retained);
      setSavedShape((prev) =>
        Array.from(new Set(prev.map((k) => keys.get(k) ?? k))),
      );
      if (!changed) setSource(shape(combine(next)));
    }
    update(next);
  }
  function move(i: number, j: number) {
    const next = options.slice();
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
      setSavedShape(rebuilt.map((r) => signature(r.options)));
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
      onInvalidCapture={(e) => {
        const el = e.target as HTMLElement;
        const hidden = el.closest("[data-tab][hidden]");
        if (hidden) {
          e.preventDefault();
          chooseTab(hidden.getAttribute("data-tab") ?? "main");
          requestAnimationFrame(() => el.focus());
        }
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (mode === "view" || uploading) return;
        const data = new FormData(e.currentTarget);
        const read = (k: string) => String(data.get(k) ?? "").trim();
        const product = {
          ...initial,
          steps,
          productionSteps,
          images,
          title: read("title"),
          category: read("category"),
          active: data.has("active"),
          description: read("description"),
        };
        if (mode === "metadata")
          return onSave({
            ...product,
            variants: stored.variants,
            fields: stored.fields,
            printRuns: stored.printRuns,
          });
        try {
          if (reserved)
            return setError("تیراژ را در بخش تیراژ و قیمت پایه وارد کنید.");
          if (pendingRun)
            return setError("ابتدا تیراژ در حال ویرایش را ثبت یا لغو کنید.");
          const clean = validateFields(plain(fields));
          if (dirty)
            return setError(
              "برای ثبت تغییرات ویژگی‌ها، ابتدا ترکیب‌ها را بسازید.",
            );
          if (autoError || preview.error)
            return setError(autoError || preview.error);
          const variants = preview.rows.map(variant);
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
          await onSave(
            forStorage({
              ...product,
              slug: read("slug"),
              fields: clean,
              pricing: preview.pricing,
              variants,
            }),
          );
        } catch (e) {
          setError(labelError(e));
        }
      }}
    >
      <div className="actions" style={{ flexWrap: "wrap" }}>
        {[
          ["main", "محصول و قیمت‌گذاری"],
          ["journey", "مراحل سفارش (" + fa(steps.length) + ")"],
          ["production", "مراحل تولید (" + fa(productionSteps.length) + ")"],
        ].map(([key, title]) => (
          <button
            type="button"
            key={key}
            aria-pressed={tab === key}
            className={tab === key ? "primary" : ""}
            onClick={() => chooseTab(key)}
          >
            {title}
          </button>
        ))}
      </div>
      <div data-tab="production" hidden={tab !== "production"}>
        <ProductionEditor
          steps={productionSteps}
          set={setProduction}
          disabled={mode === "view"}
        />
      </div>
      <div data-tab="journey" hidden={tab !== "journey"}>
        <JourneyEditor
          smsReady={smsReady}
          steps={steps}
          set={setSteps}
          disabled={mode === "view"}
        />
      </div>
      <div data-tab="main" hidden={tab !== "main"}>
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
                <select
                  name="category"
                  defaultValue={initial.category}
                  required
                >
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
            <PrintRuns
              pending={setPendingRun}
              values={runs}
              settings={settings}
              enable={() => {
                settings.setTiered(true);
                if (!formula) switchMode(true);
              }}
              change={(next, from, to) => {
                if (from && to && quantity && from !== to)
                  settings.renameValue(quantity.name, from, to, true);
                setRuns(next);
                setError("");
                setBuildError("");
              }}
            />
            <div className="panel">
              <div className="bar">
                <h2>
                  <i>۳</i>ویژگی‌ها و گزینه‌ها
                </h2>
                <div className="actions">
                  {!options.length && (
                    <button
                      type="button"
                      className="plain"
                      onClick={() => {
                        update(example.map(fieldDraft));
                        if (!runs.length)
                          setRuns(["۵۰۰ عدد", "۱۰۰۰ عدد", "۲۰۰۰ عدد"]);
                      }}
                    >
                      نمونه کارت ویزیت
                    </button>
                  )}
                  <button
                    type="button"
                    className="primary"
                    disabled={options.length >= MAX_FIELDS}
                    onClick={addField}
                  >
                    <Plus />
                    افزودن ویژگی
                  </button>
                </div>
              </div>
              {!options.length ? (
                <p className="simple-note">
                  ویژگی‌های اختیاری مثل جنس، ابعاد یا روکش را اینجا اضافه کنید.
                </p>
              ) : (
                <p>
                  برای ثبت هر گزینه روی «افزودن گزینه» بزنید یا کلید Enter را
                  فشار دهید.
                </p>
              )}
              {options.map((f, i) => (
                <div className="definition" key={f.key}>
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
                      disabled={i === options.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      <ChevronDown />
                    </button>
                    <button
                      type="button"
                      aria-label={"حذف ویژگی " + (f.name || i + 1)}
                      onClick={() =>
                        update(options.filter((_, idx) => idx !== i))
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                  <div className="field-items">
                    <label>
                      نام ویژگی
                      <input
                        ref={i === options.length - 1 ? lastName : undefined}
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
                  <OptionList
                    shared={!!quantity && settings.tiered}
                    settings={settings}
                    field={f.name.trim()}
                    enable={() => switchMode(true)}
                    title={f.name || "ویژگی " + fa(i + 1)}
                    values={f.values}
                    change={(values, rename) =>
                      changeOptions(i, values, rename)
                    }
                  />
                </div>
              ))}
              {options.length > 0 && (
                <div className="field-more">
                  {options.length < MAX_FIELDS && (
                    <button type="button" className="plain" onClick={addField}>
                      <Plus />
                      افزودن ویژگی بعدی
                    </button>
                  )}
                  <span role="status">
                    {options.length === MAX_FIELDS
                      ? "به سقف ویژگی‌ها رسیدید. "
                      : ""}
                    {fa(options.length)} از {fa(MAX_FIELDS)} ویژگی
                  </span>
                </div>
              )}
              {options.length > 0 && (
                <div className="field-preview">
                  <strong>
                    <Eye /> پیش‌نمایش گزینه‌ها
                  </strong>
                  {options.map((f, i) => (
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
                  {formula ? (
                    <small>ترکیب‌ها به‌صورت خودکار ساخته می‌شوند.</small>
                  ) : (
                    <button
                      type="button"
                      className="primary"
                      onClick={generate}
                    >
                      <Grid2x2 />
                      ساخت ترکیب‌ها
                    </button>
                  )}
                </div>
              )}
              {autoError && <p role="alert">{autoError}</p>}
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
            <PriceEditor
              slug={initial.slug}
              settings={settings}
              fields={cleanFields}
              result={preview}
              onMode={switchMode}
              numbered
            />
            {!dirty && !autoError && (
              <Rates
                key={batch + ":" + shape(fields)}
                formula={formula}
                rows={preview.rows}
                setRows={changeRates}
                fields={formula ? cleanFields : fields}
              />
            )}
          </>
        )}
      </div>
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
