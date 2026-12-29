import { randomUUID } from "node:crypto";
import { Order } from "@/models/order";
import { Artworks } from "@/models/artwork";
import { Problem } from "./http";
import type { Journey } from "./journey";
import { prepareFiles } from "./journey-files";
import { notifyTurn } from "./journey-notifications";
import { readArtwork } from "./validate-artwork";

async function optimize(owner: string, id: string) {
  const source = await Artworks.findOne({ _id: id, owner });
  if (!source) throw new Problem("فایل اولیه پیدا نشد.");
  const url = process.env.ARTWORK_AI_HOOK_URL;
  if (!url || !url.startsWith("https://"))
    throw new Problem("آدرس امن سرویس بهبود کیفیت تنظیم نشده است.", 503);
  const token = process.env.ARTWORK_AI_HOOK_TOKEN;
  const form = new FormData();
  form.set(
    "file",
    new Blob([new Uint8Array(source.bytes)], { type: source.mime }),
    source.name,
  );
  try {
    const result = await fetch(url, {
      method: "POST",
      body: form,
      headers: {
        "Idempotency-Key": id,
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      redirect: "error",
      signal: AbortSignal.timeout(60000),
    });
    if (!result.ok) throw Error();
    const file = await readArtwork(
      new Request("http://localhost/", {
        method: "POST",
        headers: {
          "Content-Type": result.headers.get("content-type") ?? "",
          "X-File-Name": "optimized",
        },
        body: result.body,
        duplex: "half",
      } as RequestInit),
    );
    return {
      owner,
      _id: randomUUID(),
      bytes: file.bytes,
      name: file.name,
      mime: file.mime,
    };
  } catch {
    throw new Problem(
      "بهبود کیفیت انجام نشد. هزینه‌ای اضافه نشد. دوباره تلاش کنید.",
      502,
    );
  }
}

export async function handleArtwork({
  notes,
  guard,
  path,
  step,
  data,
  uploads,
  owner,
  item,
  total,
  number,
  sku,
  index,
  revision,
}: {
  guard: Record<string, unknown>;
  path: string;
  step: Journey["steps"][number];
  notes: Record<string, string>;
  data: Record<string, unknown>;
  uploads: Map<number, File>;
  owner: string;
  item: number;
  total: number;
  number: string;
  sku: string;
  index: number;
  revision: number;
}) {
  const config = step.artwork!;
  const review = !!step.submittedAt;
  const choice = review ? step.choice : data.choice;
  const brief = data.brief ?? "";
  if (choice !== "design" && choice !== "ai" && choice !== "ready")
    throw new Problem("مسیر آماده‌سازی فایل را انتخاب کنید.");
  if (
    review
      ? data.decision !== "approve"
      : data.decision !== undefined ||
        typeof brief !== "string" ||
        brief.length > 2000 ||
        (choice === "design" && !brief.trim())
  )
    throw new Problem("درخواست یا توضیحات طراحی ناقص است.");
  const field = review
    ? choice === "design"
      ? 1
      : null
    : choice === "design"
      ? null
      : 0;
  if (field === null ? uploads.size : uploads.size !== 1 || !uploads.has(field))
    throw new Problem("پیوست مورد نیاز این مسیر را بررسی کنید.");
  const fee =
    !review || choice === "ready"
      ? 0
      : choice === "ai"
        ? config.aiFee
        : config.designFee;
  if (!Number.isSafeInteger(total + fee))
    throw new Problem("مبلغ سفارش معتبر نیست.");
  const { docs, files } = await prepareFiles(step, uploads, owner);
  const now = new Date().toISOString();
  const lock = path + ".processingAt";
  const conflict = () =>
    new Problem(
      "مرحله تغییر کرده یا در حال پردازش است. سفارش را تازه کنید.",
      409,
    );
  let leased = false;
  try {
    if (review && choice === "ai") {
      const source = step.files?.find((f) => f.field === 0);
      if (!source) throw conflict();
      if (
        !(await Order.updateOne(guard, { $set: { [lock]: now } })).modifiedCount
      )
        throw conflict();
      leased = true;
      guard[lock] = now;
      const output = await optimize(owner, source.id);
      docs.push(output);
      files.push({
        field: 1,
        id: output._id,
        name: output.name,
        mime: output.mime,
        size: output.bytes.length,
      });
    }
    if (docs.length) await Artworks.insertMany(docs);
    const saved = await Order.updateOne(guard, {
      $set: {
        ...notes,
        [path + ".files"]: [...(step.files ?? []), ...files],
        ...(review
          ? { [path + ".completedAt"]: new Date().toISOString() }
          : {
              [path + ".choice"]: choice,
              [path + ".answers"]: ["", "", String(brief).trim()],
              [path + ".roleKey"]:
                choice === "design" ? config.designRole : config.productionRole,
              [path + ".submittedAt"]: now,
            }),
        ...(fee ? { ["items." + item + ".serviceFee"]: fee } : {}),
      },
      $unset: { [lock]: 1 },
      $inc: {
        revision: 1,
        ...(fee ? { total: fee, ["items." + item + ".price"]: fee } : {}),
      },
    });
    if (!saved.modifiedCount) throw conflict();
    leased = false;
  } catch (error) {
    if (leased)
      await Order.updateOne({ number, [lock]: now }, { $unset: { [lock]: 1 } });
    const ids = docs.map((d) => d._id);
    if (
      ids.length &&
      !(await Order.exists({
        number,
        $or: [
          { "journeys.steps.files.id": { $in: ids } },
          { "journeys.history.entries.files.id": { $in: ids } },
        ],
      }))
    )
      await Artworks.deleteMany({ owner, _id: { $in: ids } });
    throw error;
  }
  await notifyTurn(
    number,
    revision + 1,
    sku,
    review ? { index, kind: "approved" } : undefined,
  );
  return { ok: true };
}
