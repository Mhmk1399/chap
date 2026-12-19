import { useEffect, useState } from "react";
import type { Seller } from "@/lib/seller-fields";
import styles from "./seller.module.css";
export function InvoicePreview({ seller }: { seller: Seller }) {
  const [url, setUrl] = useState(""),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [retry, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setBusy(true);
    setError("");
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/admin/seller?preview=1", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(seller),
          signal,
        });
        if (!res.ok) throw new Error((await res.json()).error);
        const file = await res.blob();
        if (!signal.aborted) setUrl(URL.createObjectURL(file));
      } catch (e) {
        if (!signal.aborted) {
          setUrl("");
          setError(
            e instanceof Error ? e.message : "ساخت پیش‌نمایش انجام نشد.",
          );
        }
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [seller, retry]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return (
    <section className={"panel " + styles.preview} aria-busy={busy}>
      <div className="bar">
        <h3>پیش‌نمایش فاکتور</h3>
        {url && !busy && (
          <a href={url} target="_blank" rel="noopener noreferrer">
            باز کردن PDF
          </a>
        )}
      </div>
      <p role="status">
        {busy
          ? "در حال ساخت پیش‌نمایش…"
          : "خریدار و اقلام نمونه‌اند. تغییرات تا زمان ذخیره موقت‌اند."}
      </p>
      {error && (
        <div role="alert">
          {error}{" "}
          <button type="button" onClick={() => refresh((n) => n + 1)}>
            تلاش دوباره
          </button>
        </div>
      )}
      {url && (
        <iframe
          title="پیش‌نمایش PDF فاکتور"
          src={url + "#toolbar=0&navpanes=0&view=FitH"}
        />
      )}
    </section>
  );
}
