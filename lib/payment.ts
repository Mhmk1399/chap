import { Purchases } from "@/models/shop";
import { requireCustomer } from "./account";
import { Problem } from "./http";
import { gateway, zarin } from "./gateways";

const valid = /^[a-zA-Z0-9]{36}$/;
const payUrl = (authority: string) => ({
  url: "https://www.zarinpal.com/pg/StartPay/" + authority,
});
export async function startPayment(number: unknown) {
  const config = gateway();
  if (!config) throw new Problem("درگاه فعال نیست.", 503);
  const { key } = await requireCustomer();
  return beginForOwner(key, number);
}
export async function beginForOwner(key: string, number: unknown) {
  const config = gateway();
  if (!config) throw new Problem("درگاه فعال نیست.", 503);
  if (typeof number !== "string" || !/^CH-[0-9A-F]{12}$/.test(number))
    throw new Problem("شماره نامعتبر است.");
  const filter = {
    number,
    owner: key,
    status: "confirmed",
    paidRef: { $exists: false },
  };
  const order = await Purchases.findOne(filter).lean();
  if (!order?.total) throw new Problem("سفارش قابل پرداخت نیست.", 409);
  if (order.authority) {
    if (await verifyPayment(order.authority))
      return { url: "/account?payment=success" };
    if (
      !order.requestedAt ||
      Date.now() - order.requestedAt.getTime() < 3600000
    )
      return payUrl(order.authority);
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
  const updated = await Purchases.updateOne(
    {
      ...filter,
      revision: order.revision,
      authority: order.authority ?? { $exists: false },
    },
    {
      $set: { authority: data.authority, requestedAt: new Date() },
      $inc: { revision: 1 },
    },
  );
  if (!updated.modifiedCount)
    throw new Problem("سفارش تغییر کرد. صفحه را تازه کنید.", 409);
  return payUrl(data.authority);
}
export async function verifyPayment(authority: string) {
  if (!valid.test(authority)) return false;
  const order = await Purchases.findOne({ authority }).lean();
  if (!order?.total) return false;
  if (order.paidRef) return true;
  const data = await zarin("verify", order.total, { authority });
  if (data.code === -51) return false;
  if (![100, 101].includes(data.code) || !/^\d+$/.test(String(data.ref_id)))
    throw new Problem("وضعیت تراکنش مشخص نیست.", 502);
  const result = await Purchases.updateOne(
    { authority, paidRef: { $exists: false }, total: order.total },
    {
      $set: { paidRef: String(data.ref_id), paidAt: new Date() },
      $inc: { revision: 1 },
    },
  );
  return (
    !!result.modifiedCount ||
    !!(await Purchases.exists({ authority, paidRef: String(data.ref_id) }))
  );
}
