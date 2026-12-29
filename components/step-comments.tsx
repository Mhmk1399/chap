"use client";
import { useState } from "react";
import { MessagesSquare } from "lucide-react";
import s from "./step-comments.module.css";
type Result = {
  messages: {
    _id: string;
    author: string;
    role: string;
    text: string;
    at: string;
  }[];
  writable: boolean;
  older: boolean;
};
export function StepComments({
  admin = false,
  ...scope
}: {
  admin?: boolean;
  number: string;
  sku: string;
  index: number;
  kind: "production" | "journey";
}) {
  const [open, toggle] = useState(false),
    [data, set] = useState<Result>(),
    [draft, edit] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function load(text?: string) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      const r = await fetch(
        admin ? "/api/admin/step-comments" : "/api/step-comments",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...scope, text }),
        },
      );
      const result = await r.json();
      if (!r.ok) throw Error(result.error);
      set(result);
      if (text) edit("");
    } catch (e) {
      fail(e instanceof Error ? e.message : "خطا در دریافت پیام‌ها");
    } finally {
      wait(false);
    }
  }
  return (
    <div className={s.thread}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          toggle(!open);
          if (!open) void load();
        }}
      >
        <MessagesSquare size={16} />
        گفت‌وگو و راهنمایی
      </button>
      {open && (
        <div className={s.body}>
          <small>
            پیام‌ها برای مشتری و تیم مجاز این سفارش نمایش داده می‌شوند.
          </small>
          {data?.older && <small>۱۰۰ پیام آخر</small>}
          {data?.messages.map((m) => (
            <div key={m._id} className={s.message}>
              <b>
                {m.author} · {m.role}
              </b>{" "}
              <small>{new Date(m.at).toLocaleString("fa-IR")}</small>
              <div>{m.text}</div>
            </div>
          ))}
          {data && !data.messages.length && (
            <small>هنوز پیامی ثبت نشده است.</small>
          )}
          {data?.writable && (
            <textarea
              aria-label="پیام این مرحله"
              placeholder="سؤال، توضیح یا راهنمایی این مرحله…"
              rows={2}
              maxLength={1500}
              value={draft}
              disabled={busy}
              onChange={(e) => edit(e.target.value)}
            />
          )}
          {error && <span role="alert">{error}</span>}
          <div>
            {data?.writable && (
              <button
                type="button"
                disabled={busy || !draft.trim()}
                onClick={() => load(draft)}
              >
                ارسال پیام
              </button>
            )}{" "}
            <button type="button" disabled={busy} onClick={() => load()}>
              {busy ? "در حال دریافت…" : "تازه‌سازی"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
