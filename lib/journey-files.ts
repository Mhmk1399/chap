import { stepAccess, type Viewer } from "./admin-types";
import { responsible } from "./journey";
import { randomUUID } from "node:crypto";
import { Artworks } from "@/models/artwork";
import { Order } from "@/models/order";
import { Problem, input } from "./http";
import { readArtwork } from "./validate-artwork";
import type { Step, JourneyFile } from "./journey";

export type JourneyAccess =
  { actor: "admin"; viewer?: Viewer } | { actor: "customer"; owner: string };
const limit = 24 * 1024 * 1024;

export async function journeyInput(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data"))
    return { data: await input(req), uploads: new Map<number, File>() };
  const origin = req.headers.get("origin");
  if (
    req.headers.get("x-journey-form") !== "1" ||
    (origin && new URL(origin).host !== req.headers.get("host"))
  )
    throw new Problem("درخواست مجاز نیست.", 403);
  const tooLarge = () =>
    new Problem("مجموع فایل‌های مرحله باید حداکثر ۲۴ مگابایت باشد.", 413);
  const max = limit + 256 * 1024;
  if (Number(req.headers.get("content-length")) > max) throw tooLarge();
  const reader = req.body?.getReader();
  if (!reader) throw new Problem("فرم خالی است.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const form = await new Response(Buffer.concat(chunks), {
    headers: { "Content-Type": req.headers.get("content-type")! },
  })
    .formData()
    .catch(() => null);
  if (!form || typeof form.get("data") !== "string")
    throw new Problem("فرم معتبر نیست.");
  const data = await input(
    new Request(req.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: String(form.get("data")),
    }),
  );
  const uploads = new Map<number, File>();
  let total = 0;
  for (const [key, file] of form) {
    if (key === "data") continue;
    const field = Number(key);
    if (!/^\d+$/.test(key) || uploads.has(field) || !(file instanceof File))
      throw new Problem("پیوست نامعتبر است.");
    total += file.size;
    if (total > limit) throw tooLarge();
    uploads.set(field, file);
  }
  return { data, uploads };
}

export async function prepareFiles(
  step: Step,
  uploads: Map<number, File>,
  owner: string,
) {
  const files: JourneyFile[] = [];
  const docs = [];
  for (const [field, file] of uploads) {
    if (step.fields[field]?.kind !== "file")
      throw new Problem("فیلد فایل معتبر نیست.");
    if (file.size > 12 * 1024 * 1024)
      throw new Problem("حجم هر فایل باید حداکثر ۱۲ مگابایت باشد.", 413);
    const { name, mime, bytes } = await readArtwork(
      new Request("http://localhost/", {
        method: "POST",
        headers: {
          "Content-Type": file.type,
          "X-File-Name": encodeURIComponent(file.name),
        },
        body: file,
      }),
    );
    const id = randomUUID();
    files.push({ field, id, name, mime, size: bytes.length });
    docs.push({ _id: id, owner, bytes, mime, name });
  }
  return { files, docs };
}

export async function journeyDownload(req: Request, access: JourneyAccess) {
  const params = new URL(req.url).searchParams;
  const number = params.get("number"),
    id = params.get("file");
  const missing = () => new Problem("پیوست یافت نشد.", 404);
  if (!number || !id) throw missing();
  const order = await Order.findOne(
    {
      number,
      ...(access.actor === "customer" ? { owner: access.owner } : {}),
      $or: [
        { "journeys.steps.files.id": id },
        { "journeys.history.entries.files.id": id },
      ],
    },
    "owner journeys status",
  ).lean();
  if (!order) throw missing();
  const me = access.actor === "admin" ? access.viewer : undefined;
  if (
    me &&
    me.permissions.orders === "none" &&
    (order.status === "cancelled" ||
      !order.journeys?.some((j) => {
        const index = j.steps.findIndex((s) => !s.completedAt),
          step = j.steps[index];
        return (
          step &&
          responsible(step) === "admin" &&
          step.claim?.userId === me.id &&
          stepAccess(me, "journey", step.roleKey, true) &&
          (step.files?.some((f) => f.id === id) ||
            j.history?.some((h) =>
              h.entries.some(
                (e) => e.index === index && e.files?.some((f) => f.id === id),
              ),
            ))
        );
      }))
  )
    throw missing();

  const file = await Artworks.findOne({ _id: id, owner: order.owner });
  if (!file) throw missing();
  const mode = params.get("preview") === "1" ? "inline" : "attachment";
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.mime,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Disposition":
        mode + "; filename*=UTF-8''" + encodeURIComponent(file.name),
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}
