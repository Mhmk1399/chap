import { guestOwner } from "@/lib/guest";
import { Order } from "@/models/order";
import { Payment } from "@/models/payment";
import { connect } from "@/lib/db";
import { gateway } from "@/lib/gateways";
import { verifyPayment } from "@/lib/payment";
export async function GET(request: Request) {
  const config = gateway();
  if (!config) return new Response(null, { status: 404 });
  const params = new URL(request.url).searchParams;
  let result = "failed";
  try {
    await connect();
    if (
      params.get("Status") === "OK" &&
      (await verifyPayment(params.get("Authority") ?? ""))
    )
      result = "success";
  } catch {
    result = "unknown";
  }
  const owner = await guestOwner();
  const authority = params.get("Authority") ?? "";
  if (owner && /^[a-zA-Z0-9]{36}$/.test(authority)) {
    try {
      const attempt = await Payment.findOne({ authority }, "order").lean();
      const order =
        attempt &&
        (await Order.findOne({ _id: attempt.order, owner }, "number").lean());
      if (order)
        return Response.redirect(
          config.origin + "/cart?order=" + encodeURIComponent(order.number),
          303,
        );
    } catch {
      result = "unknown";
    }
  }
  return Response.redirect(config.origin + "/account?payment=" + result, 303);
}
