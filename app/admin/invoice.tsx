import { useState } from "react";
import type { AdminOrder } from "@/lib/admin-types";
import { BillingInfo } from "@/components/billing";
export function AdminInvoice({
  order: o,
  edit,
  refresh,
}: {
  order: AdminOrder;
  edit: boolean;
  refresh: () => Promise<boolean>;
}) {
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const url = "/api/admin/invoices/" + encodeURIComponent(o.number);
  if (!o.billing) return null;
  return (
    <section>
      <h4>{o.billing.official ? "فاکتور رسمی" : "صورتحساب عادی"}</h4>
      <BillingInfo value={o.billing} />
      {o.invoiceIssuedAt ? (
        <a href={url} download>
          دانلود فاکتور رسمی ·{" "}
          {new Date(o.invoiceIssuedAt).toLocaleDateString("fa-IR")}
        </a>
      ) : (
        o.billing.official &&
        o.status !== "cancelled" && (
          <>
            <p>در انتظار صدور</p>
            {edit && (
              <>
                <p>
                  پس از تأیید پرداخت آنلاین، فاکتور خودکار صادر می‌شود. برای
                  سفارش‌های قبلی یا تسویه خارج از درگاه، اینجا فاکتور را صادر
                  کنید.
                </p>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !confirm(
                        "فاکتور سفارش " +
                          o.number +
                          " صادر و برای مشتری قابل دانلود شود؟ این فایل قابل جایگزینی نیست.",
                      )
                    )
                      return;
                    wait(true);
                    fail("");
                    try {
                      const r = await fetch(url, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: "{}",
                      });
                      if (!r.ok) throw new Error((await r.json()).error);
                      await refresh();
                    } catch (e) {
                      fail(e instanceof Error ? e.message : "صدور ناموفق بود.");
                    } finally {
                      wait(false);
                    }
                  }}
                >
                  {busy ? "در حال ساخت PDF…" : "صدور فاکتور"}
                </button>
                {error && <p role="alert">{error}</p>}
              </>
            )}
          </>
        )
      )}
    </section>
  );
}
