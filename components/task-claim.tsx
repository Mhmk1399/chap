"use client";
import { useState } from "react";
import type { TaskClaim } from "@/lib/types";
import type { Viewer } from "@/lib/admin-types";

export function TaskClaimControl({
  me,
  claim,
  writable,
  refresh,
  ...scope
}: {
  me: Viewer;
  claim?: TaskClaim;
  writable: boolean;
  number: string;
  sku: string;
  index: number;
  kind: "production" | "journey";
  refresh: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const mine = !!claim && claim.userId === me.id;
  async function change() {
    if (busy) return;
    if (
      claim &&
      !window.confirm(
        "با آزاد کردن کار، عضو مجاز دیگری می‌تواند آن را بگیرد. تغییرات ذخیره‌نشده از دست می‌رود. ادامه می‌دهید؟",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...scope,
          action: claim ? "release" : "start",
          startedAt: claim?.startedAt,
        }),
      });
      if (!res.ok) {
        const result = await res.json();
        if (res.status === 409) await refresh();
        throw Error(result.error);
      }
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطا در تغییر وضعیت کار");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <div className="bar">
        {claim ? (
          <div>
            <strong>
              در حال انجام توسط {claim.name}
              {mine ? " (شما)" : ""}
            </strong>{" "}
            ·{" "}
            <small>
              شروع {new Date(claim.startedAt).toLocaleString("fa-IR")}
            </small>
          </div>
        ) : (
          <span>آماده شروع · بدون مسئول</span>
        )}
        {(claim ? mine || me.owner : writable) && (
          <button
            type="button"
            className={claim ? "plain" : "primary"}
            disabled={busy}
            onClick={change}
          >
            {busy ? "در حال ثبت…" : claim ? "آزاد کردن کار" : "شروع کار"}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
