import { handleArtwork } from "./artwork-step";
import { assignment } from "./work";
import { stepAccess } from "./admin-types";
import { notifyTurn } from "./journey-notifications";
import { prepareFiles, type JourneyAccess } from "./journey-files";
import { Artworks } from "@/models/artwork";
import { Order } from "@/models/order";
import { Products } from "@/models/product";
import { Problem } from "./http";
import {
  smsDefaults,
  artworkStep,
  paymentStep,
  responsible,
  requiresApproval,
  fieldTypes,
  type Step,
  type Question,
  type Journey,
} from "./journey";
function text(value: unknown, max: number, optional = false) {
  if (
    typeof value !== "string" ||
    (!optional && !value.trim()) ||
    value.length > max
  )
    throw new Problem("عنوان، راهنما و گزینه‌های مراحل را بررسی کنید.");
  return value.trim();
}
export function parseSteps(raw: unknown): Step[] {
  if (!Array.isArray(raw) || raw.length > 30)
    throw new Problem("حداکثر ۳۰ مرحله مجاز است.");
  if (raw.filter((s) => s?.action === "payment").length > 1)
    throw new Problem("هر محصول فقط یک مرحله پرداخت دارد.");
  const art = raw.findIndex((s) => s?.action === "artwork");
  if (
    art >= 0 &&
    (raw.filter((s) => s?.action === "artwork").length !== 1 ||
      raw.findIndex((s) => s?.action === "payment") <= art)
  )
    throw new Problem("یک مرحله فایل و طراحی پیش از پرداخت مجاز است.");
  return raw.map((step, i) => {
    const withHint = (base: Step) => ({
      ...base,
      hint: text(step?.hint ?? base.hint, 1000, true),
    });
    if (step?.action === "payment") return withHint(paymentStep());
    if (step?.action === "artwork") {
      const { productionRole, designRole, aiFee, designFee } =
        step.artwork ?? {};
      if (
        ![productionRole, designRole].every(
          (r) => typeof r === "string" && assignment(r).roleKey,
        ) ||
        ![aiFee, designFee].every(
          (f) => Number.isSafeInteger(f) && f > 0 && f <= 1e9,
        )
      )
        throw new Problem(
          "هر دو نقش و هزینه مثبت طراحی و بهبود کیفیت را وارد کنید.",
        );
      return withHint(
        artworkStep({ productionRole, designRole, aiFee, designFee }),
      );
    }
    if (step?.action !== undefined)
      throw new Problem("عملیات مرحله معتبر نیست.");
    if (
      !step ||
      !["admin", "customer"].includes(step.actor) ||
      !Array.isArray(step.fields) ||
      step.fields.length > 20
    )
      throw new Problem("مسئول و فیلدهای مرحله " + (i + 1) + " را بررسی کنید.");
    if (step.smsEnabled !== undefined && typeof step.smsEnabled !== "boolean")
      throw new Problem("وضعیت ارسال پیامک معتبر نیست.");
    const smsText = text(step.smsText ?? "", 400, true);
    const template = (key: "smsRequest" | "smsApproved" | "smsRejected") => {
      const value = text(step[key] ?? smsDefaults[key], 400, !step.smsEnabled);
      if (key !== "smsRejected" && value.includes("{reason}"))
        throw new Problem("دلیل رد فقط در پیامک رد شدن قابل استفاده است.");
      return value;
    };
    if (step.smsEnabled && !smsText)
      throw new Problem("متن پیامک مرحله " + (i + 1) + " را وارد کنید.");
    if (
      step.customerApproval !== undefined &&
      typeof step.customerApproval !== "boolean"
    )
      throw new Problem("وضعیت تأیید مشتری معتبر نیست.");
    const target = step.rejectTo;
    if (Number.isInteger(target) && raw[target]?.action)
      throw new Problem("پرداخت و فایل و طراحی نمی‌توانند مقصد بازگشت باشند.");
    if (
      target !== undefined &&
      (!Number.isInteger(target) || target < 0 || target >= i)
    )
      throw new Problem(
        "مقصد رد مرحله " + (i + 1) + " باید یکی از مراحل قبلی باشد.",
      );
    const fields = step.fields.map((f: Question) => {
      if (
        !f ||
        !Object.hasOwn(fieldTypes, f.kind) ||
        typeof f.kind !== "string" ||
        typeof f.required !== "boolean"
      )
        throw new Problem("نوع فیلد معتبر نیست.");
      let options: string[] = [];
      if (f.kind === "select") {
        if (
          !Array.isArray(f.options) ||
          f.options.length < 2 ||
          f.options.length > 50
        )
          throw new Problem("برای فهرست انتخابی ۲ تا ۵۰ گزینه وارد کنید.");
        options = f.options.map((v) => text(v, 100));
        if (new Set(options).size !== options.length)
          throw new Problem("گزینه‌های تکراری را حذف کنید.");
      }
      return {
        label: text(f.label, 100),
        kind: f.kind,
        required: f.required,
        options,
      };
    });
    return {
      ...(step.smsEnabled !== undefined
        ? {
            smsEnabled: step.smsEnabled,
            smsText,
            smsRequest: template("smsRequest"),
            smsApproved: template("smsApproved"),
            smsRejected: template("smsRejected"),
          }
        : {}),
      ...(step.actor === "admin" && step.customerApproval
        ? { customerApproval: true }
        : {}),
      ...(target === undefined ? {} : { rejectTo: target }),
      ...assignment(step.roleKey),
      title: text(step.title, 100),
      actor: step.actor,
      hint: text(step.hint ?? "", 1000, true),
      fields,
    };
  });
}
export async function snapshots(
  items: {
    slug: string;
    sku: string;
    title: string;
    options: Record<string, string>;
  }[],
): Promise<Journey[]> {
  const products = await Products.find(
    { slug: { $in: items.map((i) => i.slug) } },
    "slug steps",
  ).lean();
  return items.flatMap(({ slug, sku, title, options }) => {
    const steps = products.find((p) => p.slug === slug)?.steps;
    const name = items.some((i) => i.slug === slug && i.sku !== sku)
      ? [title, ...Object.values(options)].join(" · ")
      : title;
    return steps?.length
      ? [{ sku, title: name, steps: parseSteps(steps) }]
      : [];
  });
}
export function validateAnswers(
  step: Step,
  raw: unknown,
  uploads = new Map<number, File>(),
) {
  if (!Array.isArray(raw) || raw.length !== step.fields.length)
    throw new Problem("پاسخ‌های فرم ناقص است.");
  return step.fields.map((f, i) => {
    const value = text(raw[i], f.kind === "textarea" ? 2000 : 250, true);
    if (f.kind === "file") {
      if (value || (f.required && !uploads.has(i)))
        throw new Problem("فایل «" + f.label + "» را انتخاب کنید.");
      return "";
    }
    if (!value && !f.required) return "";
    const number = value
      .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
      .replace("٫", ".");
    if (
      !value ||
      (f.kind === "checkbox" && value !== "yes") ||
      (f.kind === "select" && !f.options.includes(value)) ||
      (f.kind === "number" && !/^-?\d+(\.\d+)?$/.test(number))
    )
      throw new Problem("فیلد «" + f.label + "» را بررسی کنید.");
    return f.kind === "number" ? number : value;
  });
}
export async function completeStep(
  data: Record<string, unknown>,
  access: JourneyAccess,
  uploads = new Map<number, File>(),
) {
  const { number, sku, index } = data;
  if (
    typeof number !== "string" ||
    typeof sku !== "string" ||
    typeof index !== "number" ||
    !Number.isSafeInteger(index) ||
    index < 0
  )
    throw new Problem("مرحله نامعتبر است.");
  const scope =
    access.actor === "admin" ? { number } : { number, owner: access.owner };
  const order = await Order.findOne(
    scope,
    "journeys status revision owner items total",
  ).lean();
  if (!order) throw new Problem("سفارش یافت نشد.", 404);
  const conflict = () =>
    new Problem("این مرحله در دسترس نیست. سفارش را تازه‌سازی کنید.", 409);
  const pos = order.journeys?.findIndex((j) => j.sku === sku) ?? -1;
  const journey = order.journeys?.[pos];
  if (
    order.status === "cancelled" ||
    !journey ||
    journey.steps.findIndex((s) => !s.completedAt) !== index
  )
    throw conflict();
  const step = journey.steps[index];
  if (step.action === "payment")
    throw new Problem(
      "تکمیل این مرحله فقط با تأیید درگاه پرداخت امکان‌پذیر است.",
      403,
    );
  if (
    access.actor === "admin" &&
    access.viewer &&
    !stepAccess(access.viewer, "journey", step.roleKey, true)
  )
    throw new Problem("این مرحله به نقش شما واگذار نشده است.", 403);
  if (
    access.actor === "admin" &&
    access.viewer &&
    (!step.claim || step.claim.userId !== access.viewer.id)
  )
    throw new Problem("ابتدا مسئولیت این کار را بگیرید.", 409);
  if (responsible(step) !== access.actor)
    throw new Problem("تکمیل این مرحله به عهده شما نیست.", 403);
  // An old browser tab must never approve a newer proof.
  if ((data.round ?? 0) !== (journey.history?.length ?? 0)) throw conflict();
  const path = "journeys." + pos + ".steps." + index;
  const filter = {
    ...scope,
    _id: order._id,
    revision: order.revision,
    status: { $ne: "cancelled" },
    [path + ".completedAt"]: { $exists: false },
  };
  const reviewing = !!step.submittedAt;
  const note = data.note === undefined ? "" : data.note;
  if (typeof note !== "string" || note.length > 1000)
    throw new Problem("یادداشت مرحله باید حداکثر ۱۰۰۰ نویسه باشد.");
  const notes = note.trim()
    ? { [path + (reviewing ? ".reviewNote" : ".note")]: note.trim() }
    : {};

  if (step.action === "artwork") {
    if (data.submittedAt !== step.submittedAt) throw conflict();
    const guard = {
      ...filter,
      [path + ".processingAt"]: {
        $not: { $gt: new Date(Date.now() - 120000).toISOString() },
      },
    };
    if (!reviewing || data.decision !== "reject") {
      const item = order.items.findIndex((it) => it.sku === sku);
      if (item < 0) throw conflict();
      return handleArtwork({
        notes,
        guard,
        path,
        step,
        data,
        uploads,
        owner: order.owner,
        item,
        total: order.total,
        number,
        sku,
        index,
        revision: order.revision,
      });
    }
    Object.assign(filter, guard);
  }

  if (reviewing) {
    if (data.submittedAt !== step.submittedAt) throw conflict();
    if (uploads.size || data.answers !== undefined)
      throw new Problem("هنگام بررسی امکان تغییر پاسخ‌ها وجود ندارد.");
    if (data.decision === "approve") {
      const saved = await Order.updateOne(filter, {
        $set: { ...notes, [path + ".completedAt"]: new Date().toISOString() },
        $inc: { revision: 1 },
      });
      if (!saved.modifiedCount) throw conflict();
      await notifyTurn(number, order.revision + 1, sku, {
        index,
        kind: "approved",
      });
      return { ok: true };
    }
  } else if (data.submittedAt !== undefined) throw conflict();
  if (reviewing || step.rejectTo !== undefined) {
    if (data.decision === "reject") {
      if (
        typeof data.reason !== "string" ||
        !data.reason.trim() ||
        data.reason.length > 2000
      )
        throw new Problem("دلیل رد و اصلاحات مورد نیاز را بنویسید.");
      if (uploads.size)
        throw new Problem("برای رد مرحله فقط توضیح اصلاحات را ثبت کنید.");
      const to = reviewing ? index : step.rejectTo!;
      const entries = journey.steps
        .slice(to, reviewing ? index + 1 : index)
        .map(
          (
            { completedAt, submittedAt, answers, files, note, reviewNote },
            k,
          ) => ({
            index: to + k,
            note,
            reviewNote,
            completedAt: completedAt ?? submittedAt,
            answers,
            files,
          }),
        )
        .filter(
          (entry) =>
            !journey.steps[entry.index].action || entry.index === index,
        );
      const revision = {
        reviewer: access.actor,
        from: index,
        to,
        at: new Date().toISOString(),
        reason: data.reason.trim(),
        entries,
      };
      const clear: Record<string, 1> = { [path + ".claim"]: 1 };
      if (step.action === "artwork")
        for (const key of ["choice", "roleKey", "processingAt"])
          clear[path + "." + key] = 1;
      for (const entry of entries) {
        for (const key of [
          "completedAt",
          "submittedAt",
          "answers",
          "note",
          "reviewNote",
          "files",
          "claim",
        ])
          clear["journeys." + pos + ".steps." + entry.index + "." + key] = 1;
      }
      const result = await Order.updateOne(filter, {
        $push: { ["journeys." + pos + ".history"]: revision },
        $unset: clear,
        $inc: { revision: 1 },
      });
      if (!result.modifiedCount) throw conflict();
      await notifyTurn(number, order.revision + 1, sku, {
        index,
        kind: "rejected",
        reason: revision.reason,
      });
      return { ok: true };
    }
    if (data.decision !== "approve")
      throw new Problem("تأیید یا رد را انتخاب کنید.");
  } else if (data.decision !== undefined)
    throw new Problem("این مرحله امکان تأیید یا رد ندارد.");
  const answers = validateAnswers(step, data.answers, uploads);
  const { files, docs } = await prepareFiles(step, uploads, order.owner);
  try {
    if (docs.length) await Artworks.insertMany(docs);
    const saved = await Order.updateOne(filter, {
      $set: {
        ...notes,
        [path + ".answers"]: answers,
        ...(files.length ? { [path + ".files"]: files } : {}),
        [path + (requiresApproval(step) ? ".submittedAt" : ".completedAt")]:
          new Date().toISOString(),
      },
      $inc: { revision: 1 },
    });
    if (!saved.modifiedCount) throw conflict();
    await notifyTurn(
      number,
      order.revision + 1,
      sku,
      step.rejectTo !== undefined && !requiresApproval(step)
        ? { index, kind: "approved" }
        : undefined,
    );
    return { ok: true };
  } catch (error) {
    if (files.length) {
      const ids = files.map((f) => f.id);
      if (
        !(await Order.exists({
          _id: order._id,
          $or: [
            { "journeys.steps.files.id": { $in: ids } },
            { "journeys.history.entries.files.id": { $in: ids } },
          ],
        }))
      )
        await Artworks.deleteMany({ _id: { $in: ids }, owner: order.owner });
    }
    throw error;
  }
}
