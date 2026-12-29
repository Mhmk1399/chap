import { settlePaymentSteps } from "@/lib/payment-steps";
import { visibleJourneys } from "@/lib/journey";
import { checkout, endpoint, input, Problem } from "@/lib/shop";
import { checkoutOptions } from "@/lib/checkout";
import { guestOwner } from "@/lib/guest";
import { getAccount } from "@/lib/account";
import { Order } from "@/models/order";
import { Payment } from "@/models/payment";
import { payable } from "@/lib/delivery";
export function GET(req: Request) {
  return endpoint(async () => {
    const options = await checkoutOptions();
    const number = new URL(req.url).searchParams.get("number");
    if (!number) return options;
    const owner = (await getAccount())?.key ?? (await guestOwner());
    const order =
      owner &&
      (await Order.findOne(
        { number, owner },
        "status delivery total journeys billing.official invoiceIssuedAt",
      ).lean());
    if (!order) throw new Problem("این سفارش در دسترس نیست.", 404);
    const paid = await Payment.exists({ order: order._id, status: "paid" });
    if (
      paid &&
      order.journeys?.some((j) =>
        j.steps.some((s) => s.action === "payment" && !s.completedAt),
      )
    ) {
      const refreshed = await settlePaymentSteps(order._id);
      if (refreshed) order.journeys = refreshed.journeys;
    }
    return {
      number,
      total: order.total,
      journeys: visibleJourneys(order.journeys),
      official: order.billing?.official,
      invoiceIssuedAt: order.invoiceIssuedAt,
      cancelled: order.status === "cancelled",
      paid: !!paid,
      payment: options.payment && payable(order) && !paid,
    };
  });
}
export function POST(req: Request) {
  return endpoint(async () => checkout(await input(req)));
}
