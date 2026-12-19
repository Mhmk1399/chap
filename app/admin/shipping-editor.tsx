import { useState, useRef } from "react";
import { Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import type { ShippingConfig, ShippingMethod } from "@/lib/types";
import { deliveryLabels, deliveryTime } from "@/lib/delivery";
import { fa } from "@/components/store";
import s from "./shipping.module.css";

type Draft = Omit<ShippingMethod, "fee" | "days"> & {
  kind: "free" | "fixed" | "collect";
  amount: string;
  duration: string;
};
const draft = (m: ShippingMethod): Draft => ({
  ...m,
  kind: m.fee === null ? "collect" : m.fee === 0 ? "free" : "fixed",
  amount: m.fee ? String(m.fee) : "",
  duration: m.days == null ? "" : String(m.days),
});
const digits = (v: string) =>
  v
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[٬,]/g, "");
export function ShippingEditor({
  config,
  save,
  write,
}: {
  config: ShippingConfig;
  save: (data: object) => Promise<boolean>;
  write: boolean;
}) {
  const [rows, set] = useState(() => config.methods.map(draft));
  const [error, fail] = useState("");
  const container = useRef<HTMLFormElement>(null);
  function patch(i: number, update: Partial<Draft>) {
    set(rows.map((r, j) => (i === j ? { ...r, ...update } : r)));
    fail("");
  }
  function move(i: number, j: number) {
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    set(next);
  }
  return (
    <form
      className={"panel " + s.editor}
      ref={container}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!write) return;
        const methods = rows.map(
          ({ title, id, active, method, kind, amount, duration }) => ({
            id,
            title: title.trim(),
            active,
            method,
            fee:
              kind === "collect" ? null : kind === "free" ? 0 : Number(amount),
            days: duration === "" ? null : Number(duration),
          }),
        );
        if (!methods.some((m) => m.active))
          return fail("حداقل یک روش فعال لازم است.");
        if (
          methods.some(
            (m, i) => rows[i].kind === "fixed" && (!m.fee || m.fee > 1e12),
          )
        )
          return fail("مبلغ ثابت باید بین ۱ تا ۱٬۰۰۰٬۰۰۰٬۰۰۰٬۰۰۰ تومان باشد.");
        if (methods.some((m) => m.days !== null && m.days > 365))
          return fail("زمان تحویل حداکثر ۳۶۵ روز کاری است.");
        if (new Set(methods.map((m) => m.title)).size !== rows.length)
          return fail("نام روش‌ها باید متفاوت باشد.");
        await save({
          action: "saveShipping",
          revision: config.revision,
          methods,
        });
      }}
    >
      <div className="bar">
        <h2>روش‌های ارسال و تحویل</h2>
        <span className="pill">
          {fa(rows.filter((r) => r.active).length)} روش فعال
        </span>
        {write && (
          <button
            type="button"
            className="primary"
            disabled={rows.length >= 100}
            onClick={() => {
              const id = crypto.randomUUID();
              set([
                ...rows,
                draft({
                  id,
                  title: "",
                  method: "post",
                  active: true,
                  fee: null,
                  days: null,
                }),
              ]);
              fail("");
              requestAnimationFrame(() => {
                const el = container.current?.querySelector<HTMLInputElement>(
                  '[data-new="' + id + '"]',
                );
                el?.focus({ preventScroll: true });
                el?.scrollIntoView({ block: "center" });
              });
            }}
          >
            <Plus size={18} />
            افزودن روش ارسال
          </button>
        )}
      </div>
      <p>
        مشتری روش‌های فعال را به همین ترتیب می‌بیند. زمان تحویل از پایان چاپ
        حساب می‌شود. صفر یعنی همان روز و زمان خالی یعنی با هماهنگی.
      </p>
      {rows.map((r, i) => (
        <fieldset key={r.id} disabled={!write} className={s.row}>
          <div className="bar">
            <b>
              {fa(i + 1)} · {r.title || "روش جدید"}
            </b>
            <div className="actions">
              <label className={s.toggle}>
                <input
                  type="checkbox"
                  checked={r.active}
                  onChange={(e) => patch(i, { active: e.target.checked })}
                />
                {r.active ? "فعال" : "غیرفعال"}
              </label>
              {write && (
                <>
                  <button
                    type="button"
                    disabled={!i}
                    aria-label={"بالا بردن " + r.title}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp size={17} />
                  </button>
                  <button
                    type="button"
                    disabled={i === rows.length - 1}
                    aria-label={"پایین بردن " + r.title}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown size={17} />
                  </button>
                  <button
                    type="button"
                    aria-label={"حذف " + r.title}
                    onClick={() => {
                      if (
                        !r.title ||
                        confirm(
                          "این روش از فهرست حذف شود؟ سفارش‌های قبلی تغییری نمی‌کنند.",
                        )
                      )
                        set(rows.filter((x) => x !== r));
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </>
              )}
            </div>
          </div>
          <div className={s.fields}>
            <label>
              نام نمایشی
              <input
                required
                data-new={r.id}
                maxLength={80}
                placeholder="مثلاً پست پیشتاز"
                value={r.title}
                onChange={(e) => patch(i, { title: e.target.value })}
              />
            </label>
            <label>
              نوع تحویل
              <select
                value={r.method}
                onChange={(e) =>
                  patch(i, { method: e.target.value as Draft["method"] })
                }
              >
                {Object.entries(deliveryLabels).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              هزینه ارسال
              <select
                value={r.kind}
                onChange={(e) =>
                  patch(i, { kind: e.target.value as Draft["kind"] })
                }
              >
                <option value="fixed">مبلغ ثابت</option>
                <option value="free">رایگان</option>
                <option value="collect">پس‌کرایه</option>
              </select>
            </label>
            {r.kind === "fixed" && (
              <label>
                مبلغ (تومان)
                <input
                  required
                  inputMode="numeric"
                  dir="ltr"
                  pattern="[0-9]+"
                  value={r.amount}
                  onChange={(e) => patch(i, { amount: digits(e.target.value) })}
                />
              </label>
            )}
            <label>
              زمان تحویل (روز کاری)
              <input
                dir="ltr"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="با هماهنگی"
                value={r.duration}
                onChange={(e) => patch(i, { duration: digits(e.target.value) })}
              />
            </label>
          </div>
          <small>
            {r.method === "pickup"
              ? "بدون نیاز به نشانی"
              : r.method === "post"
                ? "نیازمند نشانی و کد رهگیری هنگام ارسال"
                : "نیازمند نشانی، کد رهگیری اختیاری"}{" "}
            ·{" "}
            {deliveryTime({
              method: r.method,
              fee: null,
              days: /^\d+$/.test(r.duration) ? Number(r.duration) : null,
            })}
          </small>
        </fieldset>
      ))}
      {write && (
        <div className={"bar " + s.foot}>
          <span role={error ? "alert" : "status"}>
            {error || "تغییرات فقط روی سفارش‌های جدید اعمال می‌شوند."}
          </span>
          <button className="primary" type="submit">
            ذخیره روش‌های ارسال
          </button>
        </div>
      )}
    </form>
  );
}
