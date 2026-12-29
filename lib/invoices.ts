import { Order } from "@/models/order";
import { Problem } from "./http";
import { getSeller } from "./seller";
import { makeInvoice } from "./invoice-pdf";
import type { Types } from "mongoose";
export type Context = { params: Promise<{ number: string }> };
export async function downloadInvoice(number: string, owner: string | null) {
  const order = await Order.findOne({
    number,
    ...(owner === null ? {} : { owner }),
  }).select("number +invoicePdf");
  if (!order?.invoicePdf) throw new Problem("فاکتور در دسترس نیست.", 404);
  return new Response(new Uint8Array(order.invoicePdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition":
        'attachment; filename="invoice-' +
        number.replace(/[^\w-]/g, "") +
        '.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
const pending = {
  "billing.official": true,
  status: { $ne: "cancelled" },
  invoiceIssuedAt: { $exists: false },
};
export async function issue(number: string) {
  const order = await Order.findOne({ number, ...pending }).lean();
  if (!order) throw new Problem("درخواست باز برای این سفارش پیدا نشد.", 409);
  if (
    order.journeys?.some((j) =>
      j.steps.some((s) => s.artwork && !s.completedAt),
    )
  )
    throw new Problem("ابتدا هزینه فایل و طراحی باید مشخص شود.", 409);
  const seller = await getSeller();
  if (!seller)
    throw new Problem(
      "ابتدا مدیر اصلی باید مشخصات فروشنده را در تنظیمات فاکتور ثبت کند.",
      409,
    );
  const invoiceIssuedAt = new Date();
  const invoicePdf = await makeInvoice(order, seller, invoiceIssuedAt);
  const saved = await Order.updateOne(
    { _id: order._id, ...pending },
    { $set: { invoiceIssuedAt, invoicePdf } },
  );
  if (!saved.modifiedCount)
    throw new Problem("وضعیت فاکتور تغییر کرده است.", 409);
  return { invoiceIssuedAt };
}
// Payment verification must succeed even if invoice settings or rendering need attention.
export async function issueAfterPayment(id: Types.ObjectId) {
  try {
    const order = await Order.findOne({ _id: id, ...pending }, "number").lean();
    if (order) await issue(order.number);
  } catch (error) {
    console.warn(
      "Invoice pending",
      String(id),
      error instanceof Problem ? error.message : "PDF generation failed",
    );
  }
}
