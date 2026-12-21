import { ArrowUp, ArrowDown, Plus, Trash2 } from "lucide-react";
import { useRef } from "react";
import {
  defaultSms,
  smsDefaults,
  smsLabels,
  requiresApproval,
  tokens,
  renderSms,
  fieldTypes,
  type Step,
  type Question,
} from "@/lib/journey";
import s from "./journey-editor.module.css";
const fa = (i: number) => (i + 1).toLocaleString("fa-IR");
function move<T>(rows: T[], from: number, to: number) {
  const copy = rows.slice();
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}
function actions(
  label: string,
  i: number,
  length: number,
  reorder: (j: number) => void,
  remove: () => void,
) {
  return (
    <div className="actions">
      <button
        type="button"
        disabled={!i}
        aria-label={"بالا بردن " + label}
        onClick={() => reorder(i - 1)}
      >
        <ArrowUp size={16} />
      </button>
      <button
        type="button"
        disabled={i === length - 1}
        aria-label={"پایین بردن " + label}
        onClick={() => reorder(i + 1)}
      >
        <ArrowDown size={16} />
      </button>
      <button type="button" aria-label={"حذف " + label} onClick={remove}>
        <Trash2 size={16} />
      </button>
    </div>
  );
}
export function JourneyEditor({
  smsReady,
  steps,
  set,
  disabled,
}: {
  smsReady?: boolean;
  steps: Step[];
  set: (next: Step[]) => void;
  disabled: boolean;
}) {
  const root = useRef<HTMLFieldSetElement>(null);
  function focus(key: string) {
    requestAnimationFrame(() => {
      const el = root.current?.querySelector<HTMLInputElement>(
        '[data-focus="' + key + '"]',
      );
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center" });
    });
  }
  function patch(i: number, update: Partial<Step>) {
    set(steps.map((step, n) => (i === n ? { ...step, ...update } : step)));
  }
  function rearrange(next: Step[]) {
    const updated = next.map((s, i) => {
      if (s.rejectTo === undefined) return s;
      const target = next.indexOf(steps[s.rejectTo]);
      if (target < 0 || target >= i) return null;
      return { ...s, rejectTo: target };
    });
    if (updated.some((s) => !s))
      return alert(
        "این تغییر مسیر برگشت را نامعتبر می‌کند. ابتدا مقصد رد را تغییر دهید یا مرحله را به حالت عادی برگردانید.",
      );
    set(updated as Step[]);
  }
  function add() {
    set([...steps, { title: "", hint: "", actor: "customer", fields: [] }]);
    focus(String(steps.length));
  }
  return (
    <fieldset className={"panel " + s.editor} disabled={disabled} ref={root}>
      <h2>مراحل سفارش</h2>
      <p>
        بعد از ثبت سفارش، هر مرحله با تکمیل مرحله قبلی باز می‌شود. مشتری و مدیر
        هر دو پاسخ‌ها را می‌بینند. تغییرات فقط برای سفارش‌های جدید اعمال
        می‌شوند.
      </p>
      {!steps.length && (
        <div className={s.empty}>
          <b>هنوز مرحله‌ای تعریف نشده</b>
          <p>
            برای نمونه، مشتری متن چاپ را وارد می‌کند، مدیر طرح را بررسی می‌کند و
            مشتری تأیید نهایی را ثبت می‌کند.
          </p>
        </div>
      )}
      {steps.map((step, i) => {
        const change = (j: number, update: Partial<Question>) =>
          patch(i, {
            fields: step.fields.map((f, n) =>
              n === j ? { ...f, ...update } : f,
            ),
          });
        return (
          <section className={s.step} key={i}>
            <div className="bar">
              <h3>مرحله {fa(i)}</h3>
              {actions(
                "مرحله " + fa(i),
                i,
                steps.length,
                (j) => rearrange(move(steps, i, j)),
                () => {
                  if (!step.title || confirm("این مرحله و فرم آن حذف شود؟"))
                    rearrange(steps.filter((_, k) => k !== i));
                },
              )}
            </div>
            <div className={s.grid}>
              <label>
                عنوان مرحله
                <input
                  required
                  maxLength={100}
                  data-focus={i}
                  placeholder="مثلاً تأیید طرح چاپ"
                  value={step.title}
                  onChange={(e) => patch(i, { title: e.target.value })}
                />
              </label>
              <label>
                مسئول تکمیل
                <select
                  value={step.actor}
                  onChange={(e) =>
                    patch(i, { actor: e.target.value as Step["actor"] })
                  }
                >
                  <option value="customer">مشتری</option>
                  <option value="admin">مدیر</option>
                </select>
              </label>
            </div>
            <label>
              راهنمای مرحله (اختیاری)
              <textarea
                rows={2}
                maxLength={600}
                value={step.hint}
                onChange={(e) => patch(i, { hint: e.target.value })}
              />
            </label>
            {step.actor === "admin" ? (
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={!!step.customerApproval}
                  onChange={(e) =>
                    patch(i, { customerApproval: e.target.checked })
                  }
                />
                نیاز به تأیید مشتری
              </label>
            ) : (
              <p>
                <b>تأیید مدیر الزامی است.</b> پاسخ مشتری قبل از ادامه برای مدیر
                فرستاده می‌شود.
              </p>
            )}
            {(step.actor === "customer" || step.customerApproval) && (
              <p>
                با رد پاسخ، همین مرحله با توضیح اجباری به فرستنده برمی‌گردد. با
                فعال بودن پیامک، درخواست تأیید هم به طرف مقابل پیامک می‌شود.
              </p>
            )}
            <div className={s.grid}>
              <label>
                نوع مرحله
                <select
                  value={step.rejectTo === undefined ? "normal" : "review"}
                  onChange={(e) =>
                    patch(i, {
                      rejectTo: e.target.value === "review" ? i - 1 : undefined,
                    })
                  }
                >
                  <option value="normal">تکمیل عادی</option>
                  <option value="review" disabled={!i}>
                    تأیید یا رد با توضیح
                  </option>
                </select>
              </label>
              {step.rejectTo !== undefined && (
                <label>
                  در صورت رد، بازگشت به
                  <select
                    value={step.rejectTo}
                    onChange={(e) =>
                      patch(i, { rejectTo: Number(e.target.value) })
                    }
                  >
                    {steps.slice(0, i).map((prior, k) => (
                      <option key={k} value={k}>
                        {fa(k)} · {prior.title || "بدون عنوان"} ·{" "}
                        {prior.actor === "admin" ? "مدیر" : "مشتری"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {step.rejectTo !== undefined ? (
              <p>
                پس از همهٔ تأییدها،{" "}
                {i === steps.length - 1
                  ? "مسیر سفارش را تکمیل می‌کند"
                  : "مرحله بعد را باز می‌کند"}
                . رد با توضیح اجباری، مرحله مقصد و مراحل بین راه را برای تکمیل
                دوباره باز می‌کند. فیلدهای این فرم برای تأیید هستند.
              </p>
            ) : (
              !i && (
                <p>از مرحله دوم می‌توانید مسیر برگشت برای اصلاح تعریف کنید.</p>
              )
            )}
            <div className={s.field}>
              <b>اطلاع‌رسانی نوبت</b>
              <p>
                اعلان پنل برای{" "}
                {step.actor === "customer"
                  ? "مشتری"
                  : "مدیران دارای دسترسی ویرایش سفارش‌ها"}{" "}
                خودکار است. در صورت بازگشت برای اصلاح هم اعلان جدید نمایش داده
                می‌شود.
              </p>
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={!!step.smsEnabled}
                  onChange={(e) =>
                    patch(i, {
                      smsEnabled: e.target.checked,
                      smsText: step.smsText ?? defaultSms,
                    })
                  }
                />
                فعال‌سازی پیامک‌های این مرحله
              </label>
              {step.smsEnabled && (
                <>
                  {!smsReady && (
                    <p role="alert">
                      کلید یا خط ارسال SMS.ir تنظیم نشده است. متن ذخیره می‌شود و
                      فعلاً فقط اعلان پنل فعال است.
                    </p>
                  )}
                  {step.actor === "admin" && (
                    <p>
                      گیرندگان پیامک، مدیران فعال دارای شماره موبایل و دسترسی
                      ویرایش سفارش‌ها هستند.
                    </p>
                  )}
                  {!requiresApproval(step) && (
                    <p>
                      درخواست تأیید زمانی ارسال می‌شود که «نیاز به تأیید مشتری»
                      فعال باشد. متن‌های نتیجه هنگام تأیید یا رد کاربرد دارند.
                    </p>
                  )}
                  {(Object.keys(smsLabels) as (keyof typeof smsDefaults)[]).map(
                    (key) => {
                      const msg = step[key] ?? smsDefaults[key];
                      const variables =
                        key === "smsRejected"
                          ? [...tokens, "{reason}"]
                          : tokens;
                      return (
                        <section className={s.sms} key={key}>
                          <label>
                            متن پیامک {smsLabels[key]}
                            <textarea
                              required
                              rows={2}
                              maxLength={400}
                              value={msg}
                              onChange={(e) =>
                                patch(i, { [key]: e.target.value })
                              }
                            />
                          </label>
                          <small>
                            {key === "smsText"
                              ? "برای مسئول مرحله"
                              : key === "smsRequest"
                                ? "برای تأییدکننده"
                                : key === "smsApproved"
                                  ? "برای ارسال‌کننده پس از تأیید"
                                  : "برای مسئول اصلاح، به جای پیام نوبت مجدد"}
                          </small>
                          <div className="actions">
                            {variables.map((token, k) => (
                              <button
                                type="button"
                                key={token}
                                disabled={msg.length + token.length + 1 > 400}
                                onClick={() =>
                                  patch(i, {
                                    [key]: (msg + " " + token).trim(),
                                  })
                                }
                              >
                                +{" "}
                                {
                                  [
                                    "شماره سفارش",
                                    "محصول",
                                    "مرحله",
                                    "دور",
                                    "دلیل رد",
                                  ][k]
                                }
                              </button>
                            ))}
                          </div>
                          {key === "smsRejected" && (
                            <small>
                              با افزودن دلیل رد، حداکثر ۱۶۰ نویسه از توضیحات در
                              پیامک می‌آید.
                            </small>
                          )}
                          <p>پیش‌نمایش با اطلاعات نمونه</p>
                          <div className={s.sample}>
                            {renderSms(
                              msg,
                              "CH-123456",
                              "کارت ویزیت",
                              step.title || "عنوان مرحله",
                              0,
                              "لطفاً اندازه لوگو را اصلاح کنید.",
                            )}
                          </div>
                        </section>
                      );
                    },
                  )}
                </>
              )}
            </div>
            {step.rejectTo === undefined && !step.fields.length && (
              <p>بدون فیلد، مسئول مرحله فقط انجام کار را ثبت می‌کند.</p>
            )}
            {step.fields.map((f, j) => (
              <div key={j} className={s.field}>
                <div className="bar">
                  <b>فیلد {fa(j)}</b>
                  {actions(
                    "فیلد " + fa(j),
                    j,
                    step.fields.length,
                    (k) => patch(i, { fields: move(step.fields, j, k) }),
                    () =>
                      patch(i, {
                        fields: step.fields.filter((_, k) => k !== j),
                      }),
                  )}
                </div>
                <div className={s.grid}>
                  <label>
                    عنوان فیلد
                    <input
                      data-focus={i + "-" + j}
                      required
                      maxLength={100}
                      value={f.label}
                      onChange={(e) => change(j, { label: e.target.value })}
                    />
                  </label>
                  <label>
                    نوع فیلد
                    <select
                      value={f.kind}
                      onChange={(e) => {
                        const kind = e.target.value as Question["kind"];
                        change(j, {
                          kind,
                          options:
                            kind === "select" && !f.options.length
                              ? ["", ""]
                              : f.options,
                        });
                      }}
                    >
                      {Object.entries(fieldTypes).map(([v, t]) => (
                        <option key={v} value={v}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {f.kind === "file" && (
                  <p>
                    هر فیلد یک فایل PDF، JPG یا PNG تا ۱۲ مگابایت می‌پذیرد. برای
                    چند فایل، فیلدهای بیشتری اضافه کنید. مجموع فایل‌های مرحله
                    حداکثر ۲۴ مگابایت است.
                  </p>
                )}
                {f.kind === "select" && (
                  <>
                    {f.options.map((value, k) => (
                      <div className={s.option} key={k}>
                        <input
                          aria-label={"گزینه " + fa(k)}
                          data-focus={i + "-" + j + "-" + k}
                          placeholder={"گزینه " + fa(k)}
                          required
                          maxLength={100}
                          value={value}
                          onChange={(e) =>
                            change(j, {
                              options: f.options.map((v, n) =>
                                n === k ? e.target.value : v,
                              ),
                            })
                          }
                        />
                        <button
                          type="button"
                          disabled={f.options.length <= 2}
                          aria-label={"حذف گزینه " + fa(k)}
                          onClick={() =>
                            change(j, {
                              options: f.options.filter((_, n) => n !== k),
                            })
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      disabled={f.options.length >= 50}
                      onClick={() => {
                        change(j, { options: [...f.options, ""] });
                        focus(i + "-" + j + "-" + f.options.length);
                      }}
                    >
                      افزودن گزینه
                    </button>
                  </>
                )}
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={f.required}
                    onChange={(e) => change(j, { required: e.target.checked })}
                  />
                  پاسخ الزامی است
                </label>
              </div>
            ))}
            <button
              type="button"
              disabled={step.fields.length >= 20}
              onClick={() => {
                patch(i, {
                  fields: [
                    ...step.fields,
                    { kind: "text", required: true, label: "", options: [] },
                  ],
                });
                focus(i + "-" + step.fields.length);
              }}
            >
              <Plus size={16} />
              افزودن فیلد
            </button>
          </section>
        );
      })}
      <button type="button" disabled={steps.length >= 30} onClick={add}>
        <Plus size={17} />
        افزودن مرحله
      </button>
    </fieldset>
  );
}
