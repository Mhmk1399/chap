import test from "node:test";
import assert from "node:assert/strict";
import { quoteDelivery, validateMethods } from "../lib/checkout";
import { payable } from "../lib/delivery";
test("server computes pickup, prepaid and collect-on-delivery prices", () => {
  const methods = validateMethods([
    {
      id: "fast",
      method: "post",
      title: "سریع",
      fee: 40000,
      days: 2,
      active: true,
    },
    {
      id: "motor",
      method: "courier",
      title: "پیک",
      fee: null,
      days: 0,
      active: true,
    },
    {
      id: "store",
      method: "pickup",
      title: "حضوری",
      days: null,
      fee: 0,
      active: true,
    },
  ]);
  assert.equal(quoteDelivery("fast", 120000, methods).total, 160000);
  assert.equal(quoteDelivery("motor", 120000, methods).delivery.fee, null);
  assert.equal(quoteDelivery("store", 120000, methods).delivery.fee, 0);
  assert.throws(() => quoteDelivery("invalid", 120000, methods));
  for (const patch of [
    { days: -1 },
    { days: 366 },
    { days: 1.5 },
    { fee: -1 },
    { fee: "0" },
    { title: "" },
    { active: false },
    { method: "other" },
  ])
    assert.throws(() => validateMethods([{ ...methods[0], ...patch }]));
  assert.throws(() => validateMethods([methods[0], methods[0]]));
});
test("checkout orders can pay before production approval but old requests cannot", () => {
  const delivery = { method: "pickup" as const, fee: 0 };
  assert.equal(payable({ status: "pending", delivery }), true);
  assert.equal(payable({ status: "pending" }), false);
  assert.equal(payable({ status: "cancelled", delivery }), false);
});
