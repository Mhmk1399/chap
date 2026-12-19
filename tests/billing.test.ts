import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBilling } from "../lib/billing";

test("billing validates each buyer and omits unused identifiers", () => {
  const buyer = {
    name: "مشتری تست",
    official: true,
    kind: "individual",
    nationalId: "۰۱۲۳۴۵۶۷۸۹",
    postalCode: "١٢٣٤٥٦٧٨٩٠",
    address: "نشانی تست",
    registration: "123",
  };
  const parsed = parseBilling(buyer, "contact");
  assert.equal(parsed.nationalId, "0123456789");
  assert.equal(parsed.postalCode, "1234567890");
  assert.equal(parsed.registration, undefined);
  assert.throws(() => parseBilling({ ...buyer, kind: "company" }, "contact"));
  assert.throws(() => parseBilling({ ...buyer, address: "" }, "contact"));
  assert.throws(() => parseBilling({ ...buyer, official: "false" }, "contact"));
  assert.deepEqual(
    parseBilling({ ...buyer, official: false }, "contact"),
    parseBilling(undefined, "contact"),
  );
});
