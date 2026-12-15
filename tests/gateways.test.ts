import test from "node:test";
import assert from "node:assert/strict";
import { gateway, rials, smsEnabled, zarin } from "../lib/gateways";

test("gateway requires HTTPS and merchant credentials", () => {
  process.env.ZARINPAL_MERCHANT_ID = "a".repeat(36);
  process.env.APP_URL = "http://example.test";
  assert.equal(gateway(), null);
  process.env.APP_URL = "https://example.test/";
  assert.equal(gateway()?.origin, "https://example.test");
  process.env.OTP_SECRET = "";
  assert.equal(smsEnabled(), false);
});
test("toman conversion rejects invalid amounts", () => {
  assert.equal(rials(72000), 720000);
  for (const v of [0, -1, 1.5, Number.MAX_SAFE_INTEGER])
    assert.throws(() => rials(v));
});
test("payment sends server amount and distinguishes failed payment from provider failure", async (t) => {
  process.env.APP_URL = "https://example.test";
  process.env.ZARINPAL_MERCHANT_ID = "a".repeat(36);
  let code = -51;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      assert.equal(body.amount, 450000);
      assert.equal(body.currency, "IRR");
      return Response.json({ errors: { code } }, { status: 400 });
    },
  );
  assert.equal((await zarin("verify", 45000, {})).code, -51);
  code = -9;
  await assert.rejects(zarin("verify", 45000, {}));
});

test("SMS.ir Verify uses a numeric template and named OTP parameter", async (t) => {
  const { sendSmsIr } = await import("../lib/gateways");
  Object.assign(process.env, {
    OTP_SECRET: "x".repeat(64),
    SMSIR_API_KEY: "fake-key",
    SMSIR_TEMPLATE_ID: "bad",
    SMSIR_OTP_PARAM: "PIN",
  });
  assert.equal(smsEnabled(), false);
  process.env.SMSIR_TEMPLATE_ID = "12345";
  assert.equal(smsEnabled(), true);
  let status = 1;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(url, "https://api.sms.ir/v1/send/verify");
      assert.equal(new Headers(options.headers).get("x-api-key"), "fake-key");
      assert.deepEqual(JSON.parse(String(options.body)), {
        mobile: "09000000001",
        templateId: 12345,
        parameters: [{ name: "PIN", value: "123456" }],
      });
      return Response.json({ status });
    },
  );
  await sendSmsIr("09000000001", "123456");
  status = 0;
  await assert.rejects(sendSmsIr("09000000001", "123456"), { status: 502 });
});
