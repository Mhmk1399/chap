import type { Billing } from "@/lib/types";
export function BillingInfo({ value: b }: { value: Billing }) {
  return (
    <div style={{ overflowWrap: "anywhere" }}>
      <b>
        {b.kind === "company" ? "حقوقی" : "حقیقی"} · {b.name}
      </b>
      {b.official && (
        <>
          <p>
            {b.kind === "company" ? "شناسه ملی" : "کد ملی"} {b.nationalId}{" "}
            {b.registration && " · شماره ثبت " + b.registration}{" "}
            {b.economicCode && " · کد اقتصادی " + b.economicCode}
          </p>
          <p>
            {b.address} · کد پستی {b.postalCode}
          </p>
        </>
      )}
    </div>
  );
}
export function InvoiceLink({
  number,
  issued,
  cancelled,
}: {
  number: string;
  issued?: string;
  cancelled?: boolean;
}) {
  return issued ? (
    <a
      className="action"
      download
      href={"/api/invoices/" + encodeURIComponent(number)}
    >
      دانلود فاکتور رسمی (PDF)
    </a>
  ) : (
    <p>
      {cancelled ? "درخواست فاکتور لغو شد" : "فاکتور رسمی · در انتظار صدور"}
    </p>
  );
}
