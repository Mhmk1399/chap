"use client";
import { useState, useRef } from "react";
import { CheckCircle2, Circle, Clock3 } from "lucide-react";
import {
  roleName,
  responsible,
  requiresApproval,
  type Journey,
  type JourneyFile,
  type Actor,
} from "@/lib/journey";
import s from "./order-journey.module.css";
function FileInput({
  name,
  label,
  required,
}: {
  name: string;
  label: string;
  required: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [selected, choose] = useState(false);
  const [error, fail] = useState("");
  return (
    <div>
      <label>
        {label}
        <input
          type="file"
          name={name}
          ref={ref}
          required={required}
          accept="application/pdf,image/jpeg,image/png"
          onChange={(e) => {
            const file = e.target.files?.[0];
            fail("");
            choose(!!file);
            if (
              file &&
              (file.size > 12 * 1024 * 1024 ||
                !["application/pdf", "image/png", "image/jpeg"].includes(
                  file.type,
                ))
            ) {
              e.target.value = "";
              choose(false);
              fail("یک فایل PDF، JPG یا PNG تا ۱۲ مگابایت انتخاب کنید.");
            }
          }}
        />
      </label>
      {selected && (
        <button
          type="button"
          onClick={() => {
            if (ref.current) ref.current.value = "";
            choose(false);
          }}
        >
          حذف فایل انتخابی
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
function Attachment({
  file,
  number,
  actor,
  label,
}: {
  file: JourneyFile;
  number: string;
  actor: Actor;
  label: string;
}) {
  const [open, toggle] = useState(false);
  const url =
    (actor === "admin" ? "/api/admin/journey" : "/api/journey") +
    "?" +
    new URLSearchParams({ number, file: file.id });
  const preview = url + "&preview=1";
  return (
    <div className={s.attachment}>
      <strong>{label}</strong>
      <span>
        <bdi>{file.name}</bdi> ·{" "}
        {Math.ceil(file.size / 1024).toLocaleString("fa-IR")} کیلوبایت
      </span>
      <div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {open ? "بستن پیش‌نمایش" : "پیش‌نمایش"}
        </button>
        <a href={preview} target="_blank" rel="noopener noreferrer">
          مشاهده در صفحه جدید
        </a>
        <a href={url} download={file.name}>
          دانلود فایل
        </a>
      </div>
      {open &&
        (file.mime === "application/pdf" ? (
          <iframe title={label} src={preview} />
        ) : (
          <img src={preview} alt={label} />
        ))}
    </div>
  );
}
export function OrderJourney({
  journey,
  number,
  actor,
  disabled = false,
  cancelled = false,
  refresh,
}: {
  journey: Journey;
  number: string;
  actor: Actor;
  disabled?: boolean;
  cancelled?: boolean;
  refresh: () => Promise<unknown>;
}) {
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const { steps, sku, history = [] } = journey;
  const round = history.length;
  const latest = history.at(-1);
  const [rejecting, chooseReject] = useState("");
  async function send(json: string, body?: FormData) {
    const r = await fetch(
      actor === "admin" ? "/api/admin/journey" : "/api/journey",
      {
        method: "POST",
        ...(body
          ? { headers: { "X-Journey-Form": "1" }, body }
          : { headers: { "Content-Type": "application/json" }, body: json }),
      },
    );
    if (!r.ok) throw new Error((await r.json()).error);
    chooseReject("");
    await refresh();
  }
  const current = steps.findIndex((step) => !step.completedAt);
  const count = current === -1 ? steps.length : current;
  return (
    <section id={"turn-" + number + "-" + sku} className={s.path}>
      <div className={s.head}>
        <strong>مراحل سفارش · {journey.title}</strong>
        <span>
          {cancelled
            ? "لغو شده"
            : current === -1
              ? "تکمیل شد"
              : count.toLocaleString("fa-IR") +
                " از " +
                steps.length.toLocaleString("fa-IR")}
        </span>
      </div>
      <progress aria-label="پیشرفت مراحل" max={steps.length} value={count} />
      {latest &&
        current >= latest.to &&
        current <= latest.from &&
        !cancelled && (
          <div className={s.notice}>
            <strong>
              {current === latest.from ? "بررسی مجدد" : "درخواست اصلاح"} · دور{" "}
              {round.toLocaleString("fa-IR")}
            </strong>
            <p>{latest.reason}</p>
          </div>
        )}
      {steps.map((step, i) => {
        const active = i === current && !cancelled;
        const reviewing = !!step.submittedAt && !step.completedAt;
        const assigned = responsible(step);
        const review = reviewing || step.rejectTo !== undefined;
        const approval = requiresApproval(step);
        const key = round + "-" + i + "-" + (step.submittedAt ?? "");
        const rejectingNow = review && rejecting === key;
        const Icon = step.completedAt ? CheckCircle2 : active ? Clock3 : Circle;
        return (
          <div key={key} className={s.step} data-active={active}>
            <div className={s.head}>
              <strong>
                <Icon size={17} />
                {(i + 1).toLocaleString("fa-IR")} · {step.title}
              </strong>
              <small>
                {roleName[assigned]} ·{" "}
                {step.completedAt
                  ? (review || step.submittedAt ? "تأیید شد · " : "") +
                    new Date(step.completedAt).toLocaleDateString("fa-IR")
                  : cancelled
                    ? "متوقف"
                    : active
                      ? assigned === actor && !disabled
                        ? "نوبت شما"
                        : reviewing
                          ? "در انتظار تأیید"
                          : "در انتظار تکمیل"
                      : "در صف"}
              </small>
            </div>
            {(step.completedAt || step.submittedAt) &&
              step.files?.map((file) => (
                <Attachment
                  key={file.id}
                  file={file}
                  number={number}
                  actor={actor}
                  label={step.fields[file.field].label}
                />
              ))}
            {(step.completedAt || step.submittedAt) &&
              step.fields.some(
                (f, k) =>
                  f.kind !== "file" ||
                  !step.files?.some((file) => file.field === k),
              ) && (
                <details open={reviewing || undefined}>
                  <summary>مشاهده پاسخ‌ها</summary>
                  {step.fields.map((f, k) =>
                    f.kind === "file" &&
                    step.files?.some((file) => file.field === k) ? null : (
                      <p key={k}>
                        <b>{f.label}‌</b> ·{" "}
                        {f.kind === "checkbox"
                          ? step.answers?.[k]
                            ? "تأیید شد"
                            : "تأیید نشد"
                          : step.answers?.[k] || "—"}
                      </p>
                    ),
                  )}
                </details>
              )}
            {active && step.hint && <p>{step.hint}</p>}
            {active && reviewing && (
              <p>
                اطلاعات {roleName[step.actor]} در انتظار تأیید{" "}
                {roleName[assigned]} است. در صورت رد، همین مرحله برای اصلاح
                برمی‌گردد.
              </p>
            )}
            {active && !reviewing && review && (
              <p>
                با تأیید،{" "}
                {approval
                  ? "پاسخ شما برای بررسی ارسال می‌شود"
                  : i === steps.length - 1
                    ? "مراحل تکمیل می‌شود"
                    : "مرحله «" + steps[i + 1].title + "» باز می‌شود"}
                . در صورت رد، سفارش به «{steps[step.rejectTo!].title}»
                برمی‌گردد.
              </p>
            )}
            {active && assigned === actor && !disabled && (
              <>
                {rejectingNow ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (busy) return;
                      const reason = String(
                        new FormData(e.currentTarget).get("reason") ?? "",
                      ).trim();
                      if (!reason) return fail("دلیل رد را بنویسید.");
                      wait(true);
                      fail("");
                      try {
                        await send(
                          JSON.stringify({
                            number,
                            sku,
                            index: i,
                            round,
                            submittedAt: step.submittedAt,
                            decision: "reject",
                            reason,
                          }),
                        );
                      } catch (err) {
                        fail(
                          err instanceof Error
                            ? err.message
                            : "ثبت درخواست انجام نشد.",
                        );
                      } finally {
                        wait(false);
                      }
                    }}
                  >
                    <label>
                      دلیل رد و اصلاحات مورد نیاز *
                      <textarea
                        autoFocus
                        name="reason"
                        required
                        maxLength={2000}
                        rows={3}
                      />
                    </label>
                    <div className={s.buttons}>
                      <button
                        type="submit"
                        className={actor === "admin" ? "primary" : "action"}
                        disabled={busy}
                      >
                        ثبت درخواست اصلاح
                      </button>
                      <button
                        type="button"
                        className={s.secondary}
                        disabled={busy}
                        onClick={() => {
                          chooseReject("");
                          fail("");
                        }}
                      >
                        انصراف
                      </button>
                    </div>
                  </form>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (busy) return;
                      const form = new FormData(e.currentTarget);
                      const body = new FormData();
                      let total = 0;
                      const answers = step.fields.map((field, k) => {
                        const value = form.get("answer" + k);
                        if (field.kind !== "file") return String(value ?? "");
                        if (value instanceof File && value.name) {
                          body.set(String(k), value);
                          total += value.size;
                        }
                        return "";
                      });
                      if (total > 24 * 1024 * 1024)
                        return fail(
                          "مجموع فایل‌ها باید حداکثر ۲۴ مگابایت باشد.",
                        );
                      const json = JSON.stringify({
                        number,
                        sku,
                        index: i,
                        round,
                        decision: review ? "approve" : undefined,
                        answers: reviewing ? undefined : answers,
                        submittedAt: step.submittedAt,
                      });
                      body.set("data", json);
                      wait(true);
                      fail("");
                      try {
                        await send(
                          json,
                          !reviewing &&
                            step.fields.some((f) => f.kind === "file")
                            ? body
                            : undefined,
                        );
                      } catch (err) {
                        fail(
                          err instanceof Error
                            ? err.message
                            : "ثبت مرحله انجام نشد.",
                        );
                      } finally {
                        wait(false);
                      }
                    }}
                  >
                    {!reviewing &&
                      step.fields.map((f, k) => {
                        const props = {
                          name: "answer" + k,
                          required: f.required,
                        };
                        const label =
                          f.label + (f.required ? " *" : " (اختیاری)");
                        if (f.kind === "file")
                          return <FileInput key={k} {...props} label={label} />;
                        return f.kind === "checkbox" ? (
                          <label key={k} className={s.check}>
                            <input {...props} type="checkbox" value="yes" />
                            {label}
                          </label>
                        ) : (
                          <label key={k}>
                            {label}
                            {f.kind === "select" ? (
                              <select {...props}>
                                <option value="">انتخاب کنید</option>
                                {f.options.map((v) => (
                                  <option key={v}>{v}</option>
                                ))}
                              </select>
                            ) : f.kind === "textarea" ? (
                              <textarea {...props} rows={3} maxLength={2000} />
                            ) : (
                              <input
                                {...props}
                                inputMode={
                                  f.kind === "number" ? "decimal" : "text"
                                }
                                maxLength={250}
                              />
                            )}
                          </label>
                        );
                      })}
                    {!reviewing &&
                      step.fields.some((f) => f.kind === "file") && (
                        <small>
                          PDF، JPG یا PNG · هر فایل تا ۱۲ و مجموع تا ۲۴ مگابایت.
                          پس از تکمیل، طرف مقابل به فایل‌ها دسترسی دارد.
                        </small>
                      )}
                    <div className={s.buttons}>
                      <button
                        disabled={busy}
                        className={actor === "admin" ? "primary" : "action"}
                        type="submit"
                      >
                        {busy
                          ? "در حال ثبت…"
                          : !reviewing && approval
                            ? step.actor === "customer"
                              ? "ارسال برای تأیید مدیر"
                              : "ارسال برای تأیید مشتری"
                            : review
                              ? "تأیید و ادامه"
                              : "تکمیل مرحله"}
                      </button>
                      {review && (
                        <button
                          type="button"
                          className={s.secondary}
                          disabled={busy}
                          onClick={() => {
                            chooseReject(key);
                            fail("");
                          }}
                        >
                          رد و درخواست اصلاح
                        </button>
                      )}
                    </div>
                  </form>
                )}
                {error && <p role="alert">{error}</p>}
              </>
            )}
          </div>
        );
      })}
      {!!history.length && (
        <details className={s.history}>
          <summary>
            تاریخچه اصلاحات و نسخه‌های قبلی ({round.toLocaleString("fa-IR")})
          </summary>
          {history.map((item, k) => (
            <div className={s.notice} key={k}>
              <strong>
                درخواست {(k + 1).toLocaleString("fa-IR")} ·{" "}
                {roleName[item.reviewer ?? steps[item.from].actor]} ·{" "}
                {new Date(item.at).toLocaleString("fa-IR")}
              </strong>
              <p>
                {item.from === item.to ? (
                  "اصلاح مرحله «" + steps[item.to].title + "»"
                ) : (
                  <>
                    از «{steps[item.from].title}» به «{steps[item.to].title}»
                  </>
                )}
              </p>
              <p>{item.reason}</p>
              {item.entries.map((entry) => (
                <div key={entry.index}>
                  <b>{steps[entry.index].title} · نسخه قبلی</b>
                  {entry.answers?.map((v, n) => {
                    const f = steps[entry.index].fields[n];
                    return f.kind === "file" ? null : (
                      <p key={n}>
                        {f.label} ·{" "}
                        {f.kind === "checkbox"
                          ? v
                            ? "تأیید شد"
                            : "تأیید نشد"
                          : v || "—"}
                      </p>
                    );
                  })}
                  {entry.files?.map((file) => (
                    <Attachment
                      key={file.id}
                      file={file}
                      number={number}
                      actor={actor}
                      label={steps[entry.index].fields[file.field].label}
                    />
                  ))}
                </div>
              ))}
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
