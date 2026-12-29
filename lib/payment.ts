import { payable } from "./delivery";
import { settlePaymentSteps } from "./payment-steps";
import { issueAfterPayment } from "./invoices";
import { Order } from "@/models/order";
import { Payment } from "@/models/payment";
import { getAccount } from "./account";
import { guestOwner } from "./guest";
import { Problem } from "./http";
import { gateway, zarin } from "./gateways";

const valid = /^[a-zA-Z0-9]{36}$/;
const payUrl = (authority: string) => ({
  url: "https://www.zarinpal.com/pg/StartPay/" + authority,
});
export async function startPayment(number: unknown) {
  const config = gateway();
  if (!config) throw new Problem("درگاه فعال نیست.", 503);
  const key = (await getAccount())?.key ?? (await guestOwner());
  if (!key) throw new Problem("نشست خرید معتبر نیست.", 401);
  return beginForOwner(key, number);
}
export async function beginForOwner(key: string, number: unknown) {
  const config = gateway();
  if (!config) throw new Problem("درگاه فعال نیست.", 503);
  if (typeof number !== "string" || !/^CH-[0-9A-F]{12}$/.test(number))
    throw new Problem("شماره نامعتبر است.");
  const filter = { number, owner: key };
  const order = await Order.findOne(filter).lean();
  const conflict = () =>
    new Problem("سفارش قابل پرداخت نیست یا تغییر کرده است.", 409);
  if (!order || !payable(order)) throw conflict();
  const paid = { order: order._id, status: "paid" };
  if (await Payment.exists(paid)) {
    await settlePaymentSteps(order._id);
    throw conflict();
  }
  const pending = await Payment.findOne({
    order: order._id,
    status: "pending",
  }).lean();
  if (pending?.authority) {
    if (await verifyPayment(pending.authority))
      return {
        url: key.startsWith("customer:")
          ? "/account?payment=success"
          : "/cart?order=" + number,
      };
    if (Date.now() - pending.requestedAt.getTime() < 3600000)
      return payUrl(pending.authority);
    const expired = await Payment.updateOne(
      { _id: pending._id, status: "pending" },
      { $set: { status: "expired" } },
    );
    if (!expired.modifiedCount) throw conflict();
  }
  const data = await zarin("request", order.total, {
    description: "سفارش چاپ " + number,
    callback_url: config.origin + "/api/payment/callback",
  });
  if (
    data.code !== 100 ||
    typeof data.authority !== "string" ||
    !valid.test(data.authority)
  )
    throw new Problem("درخواست پرداخت پذیرفته نشد.", 502);
  if (
    !(await Order.exists({ ...filter, revision: order.revision })) ||
    (await Payment.exists(paid))
  )
    throw conflict();
  try {
    await Payment.create({
      order: order._id,
      amount: order.total,
      authority: data.authority,
      status: "pending",
    });
  } catch (e) {
    if (e instanceof Error && "code" in e && e.code === 11000) throw conflict();
    throw e;
  }
  return payUrl(data.authority);
}
export async function verifyPayment(authority: string) {
  if (!valid.test(authority)) return false;
  const payment = await Payment.findOne({ authority }).lean();
  if (!payment) return false;
  if (payment.status === "paid") {
    await settlePaymentSteps(payment.order);
    await issueAfterPayment(payment.order);
    return true;
  }
  if (!(await Order.exists({ _id: payment.order, total: payment.amount })))
    return false;
  const data = await zarin("verify", payment.amount, { authority });
  if (data.code === -51) return false;
  if (![100, 101].includes(data.code) || !/^\d+$/.test(String(data.ref_id)))
    throw new Problem("وضعیت تراکنش مشخص نیست.", 502);
  const paidRef = String(data.ref_id);
  const result = await Payment.updateOne(
    { _id: payment._id, status: { $ne: "paid" } },
    { $set: { status: "paid", paidRef, paidAt: new Date() } },
    { runValidators: true },
  );
  const paid =
    !!result.modifiedCount ||
    !!(await Payment.exists({ _id: payment._id, status: "paid", paidRef }));
  if (paid) {
    await settlePaymentSteps(payment.order);
    await issueAfterPayment(payment.order);
  }
  return paid;
}
