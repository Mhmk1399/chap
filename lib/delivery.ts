import { paymentStage } from "./journey";
import type { CustomerOrder, Delivery } from "./types";
export const deliveryLabels = {
  post: "ارسال پستی",
  courier: "پیک",
  pickup: "تحویل حضوری",
};
export function payable(
  order: Pick<CustomerOrder, "status" | "delivery" | "journeys">,
) {
  const stage = paymentStage(order.journeys);
  if (stage !== "none")
    return (
      stage === "ready" &&
      !["cancelled", "shipped", "delivered"].includes(order.status)
    );
  return (
    order.status === "confirmed" ||
    (order.status === "pending" && !!order.delivery)
  );
}
export function deliveryCost(delivery: Delivery) {
  return delivery.fee === null
    ? "پس‌کرایه · پرداخت هنگام تحویل"
    : delivery.fee === 0
      ? "رایگان"
      : delivery.fee.toLocaleString("fa-IR") + " تومان";
}
export function deliveryName(d: Delivery) {
  return d.title || deliveryLabels[d.method];
}
export function deliveryTime(d: Delivery) {
  if (d.days == null) return "زمان تحویل با هماهنگی";
  return d.days === 0
    ? "همان روز آماده‌سازی"
    : d.days.toLocaleString("fa-IR") + " روز کاری پس از آماده‌سازی";
}
