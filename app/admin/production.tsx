import { TaskClaimControl } from "@/components/task-claim";
import { StepComments } from "@/components/step-comments";
import { StepAccordion, useStepKeys } from "./step-accordion";
import { StepRoleSelect } from "./step-role";
import { useState, useRef } from "react";
import { ArrowUp, ArrowDown, Trash2, Plus } from "lucide-react";
import {
  statuses,
  stepAccess,
  type Viewer,
  type ProductionOrder,
  type StepRole,
} from "@/lib/admin-types";
import type { ProductionStep, ProductionJob } from "@/lib/types";
import { fa } from "@/components/store";
import s from "./journey-editor.module.css";

export function ProductionEditor({
  roles = [],
  steps,
  set,
  disabled,
}: {
  roles?: import("@/lib/admin-types").StepRole[];
  steps: ProductionStep[];
  set: (steps: ProductionStep[]) => void;
  disabled: boolean;
}) {
  const { keys, reorder } = useStepKeys(steps);
  const root = useRef<HTMLFieldSetElement>(null);
  function arrange(next: ProductionStep[]) {
    reorder(next);
    set(next);
  }
  function move(i: number, to: number) {
    const next = steps.slice();
    next.splice(to, 0, ...next.splice(i, 1));
    arrange(next);
  }
  return (
    <div className="panel">
      <fieldset ref={root} disabled={disabled} className={s.editor}>
        <h2>مراحل تولید</h2>
        <p>
          ترتیب ساخت این محصول را تعیین کنید. تغییرات برای سفارش‌های جدید اعمال
          می‌شوند. توضیحات برای تیم تولید نمایش داده می‌شوند.
        </p>
        {!steps.length && (
          <div className={s.empty}>
            هنوز مرحله‌ای تعریف نشده. برای نمونه می‌توانید چاپ، روکش، برش و
            کنترل کیفیت را اضافه کنید.
          </div>
        )}
        {steps.map((step, i) => {
          function patch(change: Partial<ProductionStep>) {
            set(steps.map((row, k) => (i === k ? { ...row, ...change } : row)));
          }
          return (
            <StepAccordion
              key={keys[i]}
              count={steps.length}
              move={disabled ? undefined : (j) => move(i, j)}
              index={i}
              step={step}
              roles={roles}
            >
              <div className="bar">
                <b>مرحله {fa(i + 1)}</b>
                <div className="actions">
                  <button
                    type="button"
                    aria-label="انتقال به بالا"
                    disabled={!i}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="انتقال به پایین"
                    disabled={i === steps.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="حذف مرحله تولید"
                    onClick={() => {
                      if (!step.title || confirm("این مرحله تولید حذف شود؟"))
                        arrange(steps.filter((_, k) => k !== i));
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <label>
                عنوان مرحله تولید
                <input
                  required
                  maxLength={100}
                  value={step.title}
                  onChange={(e) => patch({ title: e.target.value })}
                  placeholder="مثلاً کنترل کیفیت"
                />
              </label>
              <StepRoleSelect
                kind="production"
                roles={roles}
                value={step.roleKey}
                change={(roleKey) => patch({ roleKey })}
              />
              <label>
                توضیحات و راهنمای مرحله (اختیاری)
                <textarea
                  maxLength={1000}
                  rows={3}
                  value={step.description}
                  onChange={(e) => patch({ description: e.target.value })}
                  placeholder="روش انجام کار و مواردی که باید بررسی شوند"
                />
              </label>
            </StepAccordion>
          );
        })}
        <button
          type="button"
          disabled={steps.length >= 50}
          onClick={() => {
            arrange([...steps, { title: "", description: "" }]);
            requestAnimationFrame(() => {
              const input = root.current?.querySelector<HTMLInputElement>(
                "details.definition:last-of-type input",
              );
              const panel = input?.closest("details");
              if (panel) panel.open = true;
              input?.focus();
              input?.scrollIntoView({ block: "center" });
            });
          }}
        >
          <Plus size={16} />
          افزودن مرحله تولید
        </button>
      </fieldset>
    </div>
  );
}

type Controls = {
  me: Viewer;
  roles?: StepRole[];
  task?: boolean;
  writable: boolean;
  refresh: () => Promise<boolean>;
};
export function Job({
  me,
  roles,
  task,
  order,
  job,
  writable,
  refresh,
}: { order: ProductionOrder; job: ProductionJob } & Controls) {
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const item = order.items.find((i) => i.sku === job.sku);
  const current = job.steps.findIndex((step) => !step.completedAt);
  const count = current === -1 ? job.steps.length : current;
  const closed = ["shipped", "delivered", "cancelled"].includes(order.status);
  return (
    <section className="panel" style={{ overflowWrap: "anywhere" }}>
      <div className="bar">
        <h3>
          {item?.title} · <bdi>{order.number}</bdi>
        </h3>
        <span className="pill">{statuses[order.status]}</span>
      </div>
      <p>
        {order.customer.name && order.customer.name + " · "}{" "}
        {Object.values(item?.options ?? {}).join("، ")}
      </p>
      <b>
        {current < 0
          ? "تولید تکمیل شد"
          : closed
            ? "پرونده بسته شده"
            : "مرحله جاری · " + job.steps[current].title}{" "}
        · {fa(count)} از {fa(job.steps.length)}
      </b>
      <progress
        aria-label="پیشرفت تولید"
        style={{ width: "100%", accentColor: "var(--ocean)" }}
        max={job.steps.length}
        value={count}
      />
      {job.steps.map((step, index) => {
        const active = index === current && !closed;
        return (
          <div className={active ? s.field : s.step} key={index}>
            <div className="bar">
              <b>
                {fa(index + 1)} · {step.title}
              </b>
              <small>
                {step.completedAt
                  ? "انجام شد · " +
                    (step.by ? step.by + " · " : "") +
                    new Date(step.completedAt).toLocaleString("fa-IR")
                  : active
                    ? step.claim
                      ? "در حال انجام"
                      : "آماده شروع"
                    : closed
                      ? "متوقف"
                      : "در صف"}
              </small>
            </div>
            {step.description && (
              <p style={{ whiteSpace: "pre-wrap" }}>
                <b>راهنمای اجرا</b>
                {" · "}
                {step.description}
              </p>
            )}
            {step.note && (
              <p style={{ whiteSpace: "pre-wrap" }}>
                یادداشت اجرا · {step.note}
              </p>
            )}
            {step.roleKey && (
              <small>
                مسئول ·{" "}
                {roles?.find((r) => r.key === step.roleKey)?.name ??
                  "نقش تعیین‌شده"}
              </small>
            )}
            {!task && active && (
              <TaskClaimControl
                number={order.number}
                sku={job.sku}
                kind="production"
                index={index}
                claim={step.claim}
                me={me}
                refresh={refresh}
                writable={
                  writable && stepAccess(me, "production", step.roleKey, true)
                }
              />
            )}
            {(!task || active) && (
              <StepComments
                admin
                kind="production"
                number={order.number}
                sku={job.sku}
                index={index}
              />
            )}
            {active &&
              step.claim &&
              step.claim.userId === me.id &&
              writable &&
              stepAccess(me, "production", step.roleKey, true) && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (busy) return;
                    const note = new FormData(e.currentTarget).get("note");
                    wait(true);
                    fail("");
                    try {
                      const r = await fetch("/api/admin/production", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          number: order.number,
                          sku: job.sku,
                          index,
                          note,
                        }),
                      });
                      if (!r.ok) throw new Error((await r.json()).error);
                      await refresh();
                    } catch (e) {
                      fail(
                        e instanceof Error
                          ? e.message
                          : "تکمیل مرحله انجام نشد.",
                      );
                    } finally {
                      wait(false);
                    }
                  }}
                >
                  <label>
                    یادداشت اجرای مرحله (اختیاری)
                    <textarea
                      rows={3}
                      name="note"
                      maxLength={1000}
                      placeholder="چه کاری انجام شد؟ نتیجه و نکات مهم را بنویسید."
                    />
                    <small>
                      این یادداشت در جزئیات تولید برای تیم ثبت می‌شود.
                    </small>
                  </label>
                  {error && <p role="alert">{error}</p>}
                  <button className="primary" type="submit" disabled={busy}>
                    {busy
                      ? "در حال ثبت…"
                      : index === job.steps.length - 1
                        ? "تکمیل تولید"
                        : "تکمیل و رفتن به مرحله بعد"}
                  </button>
                </form>
              )}
          </div>
        );
      })}
    </section>
  );
}
export function ProductionBoard({
  orders,
  ...controls
}: { orders: ProductionOrder[] } & Controls) {
  const [query, search] = useState(""),
    [filter, choose] = useState("active");
  const jobs = orders
    .flatMap((order) => (order.production ?? []).map((job) => ({ order, job })))
    .filter(({ order, job }) => {
      const state = ["shipped", "delivered", "cancelled"].includes(order.status)
        ? "closed"
        : job.steps.every((step) => step.completedAt)
          ? "done"
          : "active";
      return (
        (!filter || state === filter) &&
        [
          order.number,
          order.customer.name,
          order.items.find((i) => i.sku === job.sku)?.title,
          job.steps.find((s) => !s.completedAt)?.title,
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      );
    });
  return (
    <>
      <div className="panel">
        <div className="bar">
          <b>صف تولید ({fa(jobs.length)})</b>
          <input
            type="search"
            aria-label="جستجوی تولید"
            placeholder="شماره سفارش، مشتری، محصول یا مرحله"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="وضعیت تولید"
            value={filter}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="active">در جریان</option>
            <option value="done">تکمیل تولید</option>
            <option value="closed">سفارش‌های بسته</option>
            <option value="">همه</option>
          </select>
        </div>
        <p>ثبت مراحل تولید مستقل از مراحل سفارش و وضعیت ارسال است.</p>
        {!jobs.length && (
          <p>
            موردی پیدا نشد. مراحل تولید را از بخش ویرایش محصول برای سفارش‌های
            جدید تعریف کنید.
          </p>
        )}
      </div>
      {jobs.map(({ order, job }) => (
        <Job
          key={order.number + ":" + job.sku}
          order={order}
          job={job}
          {...controls}
        />
      ))}
    </>
  );
}
