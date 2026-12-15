import { randomInt, createHmac } from "node:crypto";
import mongoose from "mongoose";
import { Problem } from "./http";
import { smsEnabled, sendSmsIr } from "./gateways";

const collection = () => mongoose.connection.collection("phoneChallenges");
const signature = (phone: string, code: string) =>
  createHmac("sha256", process.env.OTP_SECRET!)
    .update(phone + ":" + code)
    .digest("hex");
export async function sendCode(phone: string) {
  if (!smsEnabled()) throw new Problem("ارسال پیامک فعال نیست.", 503);
  const now = Date.now(),
    code = String(randomInt(100000, 1000000));
  const codes = collection();
  await codes.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
  await codes.createIndex({ phone: 1 }, { unique: true });
  try {
    await codes.updateOne(
      { phone, next: { $lte: now } },
      {
        $set: {
          next: now + 60000,
          expires: new Date(now + 120000),
          attempts: 0,
          hash: signature(phone, code),
        },
      },
      { upsert: true },
    );
  } catch (e) {
    if (e instanceof Error && "code" in e && e.code === 11000)
      throw new Problem("برای ارسال مجدد یک دقیقه صبر کنید.", 429);
    throw e;
  }
  // Bound the total number of sends, even across many different numbers.
  const bucket = String(Math.floor(now / 3600000));
  const quota = await codes.findOneAndUpdate(
    { phone: bucket },
    { $inc: { count: 1 }, $set: { expires: new Date(now + 7200000) } },
    { upsert: true, returnDocument: "after" },
  );
  if (!quota || quota.count > 100)
    throw new Problem("سقف ارسال پیامک پر شده است.", 429);
  await sendSmsIr(phone, code);
  return { sent: true };
}
export async function verifyCode(phone: string, code: string) {
  if (!smsEnabled() || !/^\d{6}$/.test(code))
    throw new Problem("کد شش رقمی را وارد کنید.");
  const codes = collection();
  const doc = await codes.findOneAndUpdate(
    {
      phone,
      expires: { $gt: new Date() },
      attempts: { $lt: 5 },
      hash: { $exists: true },
    },
    { $inc: { attempts: 1 } },
  );
  if (
    !doc ||
    !(
      await codes.updateOne(
        {
          _id: doc._id,
          hash: signature(phone, code),
          expires: { $gt: new Date() },
        },
        { $unset: { hash: 1 } },
      )
    ).modifiedCount
  )
    throw new Problem("کد نامعتبر یا منقضی شده است.", 401);
}
