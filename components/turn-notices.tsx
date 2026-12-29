"use client";
import { useEffect, useState } from "react";
import { Bell, ChevronDown } from "lucide-react";
import { turns, type Turn, type Actor } from "@/lib/journey";
import type { CustomerOrder } from "@/lib/types";
import s from "./turn-notices.module.css";
export function TurnNotices({
  me,
  actor,
  orders,
  open,
}: {
  me?: import("@/lib/admin-types").Viewer;
  actor: Actor;
  orders: CustomerOrder[];
  open: (turn: Turn) => Promise<void>;
}) {
  const [list, update] = useState(() => turns(orders, actor, me));
  const [expanded, toggle] = useState(false),
    [error, fail] = useState(false);
  useEffect(() => {
    update(turns(orders, actor, me));
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const res = await fetch(
          actor === "admin" ? "/api/admin/notifications" : "/api/notifications",
          { cache: "no-store", signal: controller.signal },
        );
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) update([]);
          throw new Error();
        }
        const rows = await res.json();
        if (!controller.signal.aborted) {
          update(rows);
          fail(false);
        }
      } catch {
        if (!controller.signal.aborted) fail(true);
      } finally {
        pending = false;
      }
    }
    const timer = setInterval(load, 30000);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", load);
    };
  }, [orders, actor, me]);
  return (
    <section className={s.root}>
      <button
        type="button"
        className={s.toggle}
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        <Bell size={18} />
        <span aria-live="polite">
          اعلان‌های سفارش · {list.length.toLocaleString("fa-IR")} مرحله در
          انتظار شما
        </span>
        <ChevronDown size={16} />
      </button>
      {expanded && (
        <div className={s.list}>
          {error && <p role="alert">به‌روزرسانی اعلان‌ها انجام نشد.</p>}
          {!list.length && !error && <p>همه مراحل شما انجام شده‌اند.</p>}
          {list.map((t) => (
            <button
              type="button"
              key={t.number + "-" + t.sku}
              onClick={async () => {
                toggle(false);
                await open(t);
                requestAnimationFrame(() => {
                  const el = document.getElementById(
                    "turn-" + t.number + "-" + t.sku,
                  );
                  const details = el?.closest("details");
                  if (details) details.open = true;
                  el?.scrollIntoView({ block: "center", behavior: "smooth" });
                });
              }}
            >
              <b>
                {t.returned ? "درخواست اصلاح · " : ""}
                {t.title}
              </b>
              <span>
                {t.product} · <bdi>{t.number}</bdi>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
