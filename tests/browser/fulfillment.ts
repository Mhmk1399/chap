import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";

import type { BrowserContext, Page } from "playwright-core";
import sharp from "sharp";
import { User } from "../../models/user";
import { Sessions } from "../../models/session";
import { Shipment } from "../../models/shipment";
import { Order } from "../../models/order";
import { paymentStep } from "../../lib/journey";
const titles = ["چاپ اولیه", "برش نهایی", "بسته‌بندی"];
export const steps = {
  steps: [
    paymentStep(),
    {
      actor: "customer",
      title: "فایل نهایی",
      hint: "فایل را ارسال کنید",
      fields: [
        { kind: "file", label: "فایل چاپ", required: true, options: [] },
      ],
    },
  ],
  productionSteps: titles.map((title) => ({
    title,
    description: "کنترل " + title,
  })),
};
export async function signInCustomer(ctx: BrowserContext, url: string) {
  const user = await User.create({
    name: "مشتری آزمایشی",
    passwordHash: randomBytes(32).toString("hex"),
    role: "user",
    phone: "09123456789",
  });
  const token = randomBytes(32).toString("hex");
  await Sessions.create({
    scope: "shop",
    subject: String(user._id),
    revision: user.revision,
    digest: createHash("sha256").update(token).digest("hex"),
    expires: new Date(Date.now() + 3600000),
  });
  await ctx.addCookies([
    {
      name: "chap_customer",
      value: token,
      url,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}
export async function fulfillment(p: Page, a: Page, number: string) {
  const order = () => Order.findOne({ number }).lean().orFail();
  const nav = (page: Page, name: RegExp) =>
    page.getByRole("button", { name }).first().click();
  await nav(p, /کارتابل من/);
  const buffer = await sharp({
    create: { width: 128, height: 128, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({ name: "proof.png", mimeType: "image/png", buffer });
  await nav(p, /ارسال برای تأیید مدیر/);
  await p.locator("input[type=file]").first().waitFor({ state: "detached" });
  const uploaded = (await order()).journeys![0].steps[1];
  assert.ok(uploaded.submittedAt && !uploaded.completedAt);
  await a.goto("/admin");
  await a.locator("#password").fill(process.env.ADMIN_PASSWORD!);
  await nav(a, /ورود به پنل/);
  await nav(a, /کارتابل تیم/);
  const task = (title: string) =>
    a
      .locator("section.panel")
      .filter({
        has: a.locator("strong", { hasText: title }),
        hasText: number,
      });
  const review = task("فایل نهایی");
  await review.getByRole("button", { name: /شروع کار/ }).click();
  const link = review.getByRole("link", { name: /دانلود فایل/ }).first();
  assert.equal(await link.getAttribute("download"), "proof.png");
  const downloaded = await link.evaluate(async (el) => {
    const res = await fetch((el as HTMLAnchorElement).href);
    return {
      status: res.status,
      data: Array.from(new Uint8Array(await res.arrayBuffer())),
    };
  });
  assert.equal(downloaded.status, 200);
  assert.deepEqual(Buffer.from(downloaded.data), buffer);
  await review.getByRole("button", { name: /تأیید و ادامه/ }).click();
  await review.waitFor({ state: "hidden" });
  assert.ok((await order()).journeys![0].steps[1].completedAt);
  const details = a
    .locator("details")
    .filter({ has: a.locator("summary bdi", { hasText: number }) });
  async function status(value: string, label: string) {
    await nav(a, /سفارش‌ها/);
    const summary = details.locator("summary").first();
    await summary.waitFor();
    if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open)))
      await summary.click();
    await details.getByLabel("وضعیت جدید").selectOption(value);
    await details.getByRole("button", { name: "ثبت وضعیت" }).click();
    await summary.getByText(label).waitFor();
    assert.equal((await order()).status, value);
  }
  await status("confirmed", "تأیید شده");
  await status("printing", "در حال چاپ");
  await nav(a, /کارتابل تیم/);
  for (const [i, title] of titles.entries()) {
    const card = task("تولید · " + title);
    await card.getByRole("button", { name: /شروع کار/ }).click();
    const note = "کنترل شد " + title;
    await card.locator("textarea[name=note]").fill(note);
    await card.getByRole("button", { name: /^تکمیل/ }).click();
    await card.waitFor({ state: "hidden" });
    const done = (await order()).production![0].steps[i];
    assert.ok(done.completedAt && done.by);
    assert.equal(done.note, note);
    await p.goto("/account?view=shop");
    await p.locator("summary", { hasText: number }).click();
    await p
      .getByText(
        titles[i + 1] ? "مرحله فعلی · " + titles[i + 1] : "تولید تکمیل شد",
        { exact: true },
      )
      .waitFor();
    assert.equal(
      await p.getByLabel("پیشرفت تولید").getAttribute("value"),
      String(i + 1),
    );
  }
  await status("ready", "آماده تحویل");
  await nav(a, /ارسال‌ها/);
  const tracking = "123456789012345678901234";
  await a.getByLabel("کد رهگیری", { exact: true }).fill(tracking);
  const select = a.getByLabel("وضعیت ارسال", { exact: true });
  for (const value of ["shipped", "delivered"]) {
    if (value === "delivered") a.once("dialog", (d) => d.accept());
    await select.selectOption(value);
    await nav(a, /ثبت تغییرات/);
    if (value === "shipped")
      await select
        .locator("option[value=delivered]")
        .waitFor({ state: "attached" });
    else await select.waitFor({ state: "detached" });
    const current = await order();
    assert.equal(current.status, value);
    const shipment = await Shipment.findById(current.shipment).lean().orFail();
    assert.equal(shipment.status, value);
    assert.equal(shipment.tracking, tracking);
    assert.ok(shipment.shippedAt);
    assert.equal(Boolean(shipment.deliveredAt), value === "delivered");
    await p.goto("/account?view=shop");
    await nav(p, /ارسال‌های من/);
    await p.getByText(tracking, { exact: true }).first().waitFor();
    await p
      .getByText(value === "shipped" ? /زمان ارسال/ : /زمان تحویل/)
      .first()
      .waitFor();
  }
}
