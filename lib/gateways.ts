import { Problem } from "./http";
export function gateway() {
  const { APP_URL: url, ZARINPAL_MERCHANT_ID: id } = process.env;
  if (!url || !id || !/^[a-f0-9-]{36}$/i.test(id)) return null;
  try {
    const origin = new URL(url);
    if (
      origin.protocol !== "https:" ||
      origin.origin !== url.replace(/\/$/, "")
    )
      return null;
    return { origin: origin.origin, id };
  } catch {
    return null;
  }
}
function smsConfig() {
  const key = process.env.SMSIR_API_KEY?.trim();
  const id = process.env.SMSIR_TEMPLATE_ID?.trim() ?? "";
  const name = (process.env.SMSIR_OTP_PARAM ?? "CODE").trim();
  if (
    !key ||
    !/^[1-9]\d*$/.test(id) ||
    !Number.isSafeInteger(Number(id)) ||
    !name ||
    /[#\s]/.test(name) ||
    (process.env.OTP_SECRET?.length ?? 0) < 32
  )
    return null;
  return { key, templateId: Number(id), name };
}
export function smsEnabled() {
  return !!smsConfig();
}
export async function sendSmsIr(mobile: string, code: string) {
  const config = smsConfig();
  if (!config) throw new Problem("ارسال پیامک فعال نیست.", 503);
  const res = await fetch("https://api.sms.ir/v1/send/verify", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-API-KEY": config.key,
    },
    body: JSON.stringify({
      mobile,
      templateId: config.templateId,
      parameters: [{ name: config.name, value: code }],
    }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok || (await res.json())?.status !== 1)
    throw new Problem("ارسال پیامک انجام نشد.", 502);
}
export function rials(total: number) {
  if (
    total <= 0 ||
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(total * 10)
  )
    throw new Problem("مبلغ سفارش معتبر نیست.");
  return total * 10;
}
export async function zarin(
  path: "request" | "verify",
  total: number,
  body: Record<string, string>,
) {
  const config = gateway();
  if (!config) throw new Problem("درگاه فعال نیست.", 503);
  const response = await fetch(
    "https://api.zarinpal.com/pg/v4/payment/" + path + ".json",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        ...body,
        merchant_id: config.id,
        amount: rials(total),
        currency: "IRR",
      }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    },
  );
  const result = await response.json();
  if (path === "verify" && result?.errors?.code === -51) return { code: -51 };
  if (!response.ok || !result?.data?.code)
    throw new Problem("ارتباط با درگاه ناموفق بود.", 502);
  return result.data;
}

export function journeySmsConfigured() {
  const line = process.env.SMSIR_LINE_NUMBER?.trim() ?? "";
  return (
    !!process.env.SMSIR_API_KEY?.trim() &&
    /^[1-9]\d*$/.test(line) &&
    Number.isSafeInteger(Number(line))
  );
}
export async function sendJourneySms(mobiles: string[], messageText: string) {
  if (!journeySmsConfigured())
    throw new Problem("خط پیامک مراحل تنظیم نشده است.", 503);
  const res = await fetch("https://api.sms.ir/v1/send/bulk", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-API-KEY": process.env.SMSIR_API_KEY!.trim(),
    },
    body: JSON.stringify({
      lineNumber: Number(process.env.SMSIR_LINE_NUMBER),
      messageText,
      mobiles,
      sendDateTime: null,
    }),
    signal: AbortSignal.timeout(6000),
    redirect: "error",
    cache: "no-store",
  });
  if (!res.ok || (await res.json())?.status !== 1)
    throw new Problem("ارسال پیامک مرحله انجام نشد.", 502);
}
