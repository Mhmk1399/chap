import { StepComments } from "@/components/step-comments";
import type { CustomerOrder } from "@/lib/types";
import s from "./account.module.css";

export function ProductionProgress({
  blocked,
  number,
  sku,
  steps,
  status,
}: {
  blocked: boolean;
  number: string;
  sku: string;
  steps?: NonNullable<CustomerOrder["productionProgress"]>[number]["steps"];
  status: CustomerOrder["status"];
}) {
  if (!steps?.length) return null;
  const current = steps.findIndex((step) => !step.done);
  const completed = steps.filter((step) => step.done).length;
  const closed =
    blocked || ["cancelled", "shipped", "delivered"].includes(status);
  const headline =
    current === -1
      ? "تولید تکمیل شد"
      : status === "cancelled"
        ? "تولید متوقف شد"
        : blocked
          ? "در انتظار تکمیل مراحل سفارش و تأییدها"
          : closed
            ? "سوابق تولید"
            : "مرحله فعلی · " + steps[current].title;
  return (
    <section className={s.production} aria-label="مراحل تولید">
      <div className={s.bar}>
        <strong>{headline}</strong>
        <small>
          {completed.toLocaleString("fa-IR")} از{" "}
          {steps.length.toLocaleString("fa-IR")} مرحله انجام شده
        </small>
      </div>
      <progress
        aria-label="پیشرفت تولید"
        value={completed}
        max={steps.length}
      />
      <ol>
        {steps.map((step, index) => {
          const active = !closed && current === index;
          return (
            <li key={index} aria-current={active ? "step" : undefined}>
              <span>{step.title}</span>
              <small>
                {step.done
                  ? "✓ انجام شد"
                  : active
                    ? "در حال انجام"
                    : blocked
                      ? "در انتظار"
                      : closed
                        ? "تکمیل ثبت نشده"
                        : "در صف"}
              </small>
              <StepComments
                number={number}
                sku={sku}
                index={index}
                kind="production"
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
