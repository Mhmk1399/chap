import { Order } from "@/models/order";
import { Role } from "@/models/user";
import {
  stepAccess,
  type WorkTask,
  type Viewer,
  type StepRole,
} from "./admin-types";
import { productionBlocked, responsible, visibleJourneys } from "./journey";
import { Problem } from "./http";

export function assignment(value: unknown) {
  if (value == null || value === "") return {};
  if (typeof value !== "string" || !value.trim() || value.length > 80)
    throw new Problem("نقش مسئول معتبر نیست.");
  return { roleKey: value };
}
export async function stepRoles(): Promise<StepRole[]> {
  return (
    await Role.find({}, "key name permissions").sort({ name: 1 }).lean()
  ).map(({ key, name, permissions: p }) => ({
    key,
    name,
    journey: p.orders === "write" || p.tasks === "write",
    production: (p.production ?? p.orders) === "write" || p.tasks === "write",
  }));
}
export async function validateRoles(product: {
  steps?: import("./journey").Step[];
  productionSteps?: { roleKey?: string }[];
}) {
  const journeys = (product.steps ?? []).flatMap<{ roleKey?: string }>((s) =>
      s.artwork
        ? [
            { roleKey: s.artwork.productionRole },
            { roleKey: s.artwork.designRole },
          ]
        : [s],
    ),
    jobs = product.productionSteps ?? [];
  if (![...journeys, ...jobs].some((s) => s.roleKey)) return;
  const roles = await stepRoles();
  for (const kind of ["production", "journey"] as const) {
    for (const step of kind === "production" ? jobs : journeys) {
      if (step.roleKey && !roles.some((r) => r.key === step.roleKey && r[kind]))
        throw new Problem(
          "نقش مسئول باید دسترسی مدیریت کارتابل یا بخش مربوط را داشته باشد.",
        );
    }
  }
}
export async function workQueue(
  me: Viewer,
  roles: StepRole[],
): Promise<WorkTask[]> {
  const orders = await Order.find(
    {
      status: { $ne: "cancelled" },
      $or: [
        { "journeys.0": { $exists: true } },
        { "production.0": { $exists: true } },
      ],
    },
    "number status items.sku items.options items.title journeys production",
  )
    .sort({ submittedAt: 1 })
    .lean();
  const tasks: WorkTask[] = [];
  for (const o of orders) {
    for (const kind of ["journey", "production"] as const) {
      if (
        kind === "production" &&
        (productionBlocked(o.journeys) ||
          ["shipped", "delivered"].includes(o.status))
      )
        continue;
      for (const job of (kind === "production"
        ? o.production
        : visibleJourneys(o.journeys, true)) ?? []) {
        const index = job.steps.findIndex((s) => !s.completedAt),
          step = job.steps[index];
        if (!step || ("actor" in step && responsible(step) !== "admin"))
          continue;
        const item = o.items.find((i) => i.sku === job.sku);
        const writable = stepAccess(me, kind, step.roleKey, true);
        const base = {
          number: o.number,
          status: o.status,
          title: item?.title ?? job.sku,
          sku: job.sku,
          index,
          stage: step.title,
          claim: step.claim,
          reviewing: "submittedAt" in step && !!step.submittedAt,
          roleName:
            roles.find((r) => r.key === step.roleKey)?.name ?? "مدیران مجاز",
          writable,
          options: writable ? (item?.options ?? {}) : {},
        };
        // Shared cards expose status only. Load work materials for the current operator.
        if (!writable || !step.claim || step.claim.userId !== me.id) {
          tasks.push({ ...base, kind });
          continue;
        }
        if ("title" in job) {
          const scoped =
            me.permissions.orders !== "none"
              ? job
              : {
                  ...job,
                  steps: job.steps.map((s, i) =>
                    i === index
                      ? s
                      : {
                          ...s,
                          answers: undefined,
                          note: undefined,
                          reviewNote: undefined,
                          files: undefined,
                          hint: "",
                          fields: [],
                        },
                  ),
                  history: job.history?.map((h) => ({
                    ...h,
                    entries: h.entries.filter((e) => e.index === index),
                  })),
                };
          tasks.push({ ...base, kind: "journey", job: scoped });
        } else
          tasks.push({
            ...base,
            kind: "production",
            job: {
              sku: job.sku,
              steps: job.steps.map(
                (
                  { title, description, completedAt, roleKey, claim, by },
                  i,
                ) => ({
                  title,
                  description: i === index ? description : "",
                  completedAt,
                  roleKey,
                  claim,
                  by,
                }),
              ),
            },
          });
      }
    }
  }
  return tasks;
}

export async function takeTask(data: Record<string, unknown>, me: Viewer) {
  const { number, sku, index, kind, action } = data;
  if (
    !me.id ||
    typeof number !== "string" ||
    typeof sku !== "string" ||
    typeof index !== "number" ||
    !Number.isSafeInteger(index) ||
    index < 0 ||
    (kind !== "production" && kind !== "journey") ||
    (action !== "start" && action !== "release")
  )
    throw new Problem("مشخصات کار معتبر نیست.");
  const conflict = () =>
    new Problem("وضعیت کار تغییر کرده است. کارتابل را تازه کنید.", 409);
  const key = kind === "production" ? "production" : "journeys";
  const order = await Order.findOne(
    { number },
    "status revision journeys" + (kind === "production" ? " production" : ""),
  ).lean();
  if (
    !order ||
    order.status === "cancelled" ||
    (kind === "production" && ["shipped", "delivered"].includes(order.status))
  )
    throw conflict();
  if (
    kind === "production" &&
    action === "start" &&
    productionBlocked(order.journeys)
  )
    throw new Problem(
      "ابتدا تمام مراحل سفارش و تأییدهای لازم را تکمیل کنید.",
      409,
    );
  const pos = order[key]?.findIndex((j) => j.sku === sku) ?? -1;
  const job = order[key]?.[pos],
    step = job?.steps[index];
  if (
    !step ||
    job?.steps.findIndex((s) => !s.completedAt) !== index ||
    ("actor" in step && responsible(step) !== "admin")
  )
    throw conflict();
  if (action === "start" && !stepAccess(me, kind, step.roleKey, true))
    throw new Problem("این مرحله به نقش شما واگذار نشده است.", 403);
  if (action === "release" && !me.owner && step.claim?.userId !== me.id)
    throw new Problem(
      "فقط مسئول کار یا مدیر اصلی می‌تواند کار را آزاد کند.",
      403,
    );
  if (
    action === "start"
      ? !!step.claim
      : !step.claim || step.claim.startedAt !== data.startedAt
  )
    throw conflict();
  const path = key + "." + pos + ".steps." + index + ".claim";
  const result = await Order.updateOne(
    {
      _id: order._id,
      revision: order.revision,
      ...(kind === "journey" && action === "release"
        ? {
            [key + "." + pos + ".steps." + index + ".processingAt"]: {
              $not: { $gt: new Date(Date.now() - 120000).toISOString() },
            },
          }
        : {}),
      [path + ".userId"]:
        action === "start" ? { $exists: false } : step.claim!.userId,
    },
    {
      ...(action === "start"
        ? {
            $set: {
              [path]: {
                userId: me.id,
                name: me.name,
                startedAt: new Date().toISOString(),
              },
            },
          }
        : { $unset: { [path]: 1 } }),
      $inc: { revision: 1 },
    },
  );
  if (!result.modifiedCount) throw conflict();
  return { ok: true };
}
