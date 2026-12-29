import { useState } from "react";
import type { AdminData } from "@/lib/admin-types";
import { OrderJourney } from "@/components/order-journey";
import { TaskClaimControl } from "@/components/task-claim";
import { Job } from "./production";
import { fa } from "@/components/store";
export function TaskBoard({
  data,
  refresh,
}: {
  data: AdminData;
  refresh: () => Promise<boolean>;
}) {
  const [kind, select] = useState(""),
    [query, search] = useState(""),
    [state, filter] = useState("");
  const tasks = (data.tasks ?? []).filter(
    (t) =>
      (!kind || t.kind === kind) &&
      (!state ||
        (state === "mine"
          ? !!t.claim && t.claim.userId === data.me.id
          : state === "available"
            ? t.writable && !t.claim
            : state === "busy"
              ? !!t.claim
              : !t.claim)) &&
      [t.number, t.title, t.roleName, t.stage, t.claim?.name]
        .join(" ")
        .includes(query.trim()),
  );
  return (
    <>
      <div className="panel">
        <div className="bar">
          <h2>کارتابل تیم · {fa(tasks.length)} کار باز</h2>
          <select
            aria-label="وضعیت کار"
            value={state}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">همه کارها</option>
            <option value="mine">در دست من</option>
            <option value="available">قابل شروع برای من</option>
            <option value="busy">در حال انجام</option>
            <option value="free">بدون مسئول</option>
          </select>
          <select
            aria-label="نوع کار"
            value={kind}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">همه مراحل</option>
            <option value="journey">سفارش و تأیید</option>
            <option value="production">تولید</option>
          </select>
          <input
            type="search"
            placeholder="سفارش، محصول، مرحله، نقش یا مسئول"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <p>
          همه اعضای تیم وضعیت کارها را می‌بینند. با شروع کار، نام شما به‌عنوان
          مسئول این مرحله ثبت می‌شود. مرحله بعد با مسئولیت تازه آغاز می‌شود.
        </p>
        {!tasks.length && <p>کاری با این مشخصات پیدا نشد.</p>}
      </div>
      {tasks.map((t) => (
        <section
          className="panel"
          key={[t.number, t.sku, t.kind, t.index].join(":")}
        >
          <div className="bar">
            <strong>
              {t.kind === "production"
                ? "تولید"
                : t.reviewing
                  ? "درخواست تأیید"
                  : "سفارش"}{" "}
              · {t.stage}
            </strong>
            <span className="pill">{t.roleName}</span>
          </div>
          <p>
            <bdi>{t.number}</bdi> · {t.title} · مرحله {fa(t.index + 1)}
          </p>
          <TaskClaimControl
            me={data.me}
            claim={t.claim}
            number={t.number}
            kind={t.kind}
            sku={t.sku}
            index={t.index}
            writable={t.writable}
            refresh={refresh}
          />
          {t.job &&
            (t.kind === "journey" ? (
              <OrderJourney
                key={t.claim?.startedAt}
                task
                me={data.me}
                roles={data.stepRoles}
                actor="admin"
                disabled={!t.writable}
                number={t.number}
                journey={t.job}
                refresh={refresh}
              />
            ) : (
              <Job
                key={t.claim?.startedAt}
                task
                me={data.me}
                roles={data.stepRoles}
                order={{
                  number: t.number,
                  status: t.status,
                  customer: { name: "" },
                  items: [{ sku: t.sku, title: t.title, options: t.options }],
                }}
                job={t.job}
                refresh={refresh}
                writable={t.writable}
              />
            ))}
        </section>
      ))}
    </>
  );
}
