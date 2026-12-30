import { stepAccess, type Viewer } from "./admin-types";
export type JourneyFile = {
  id: string;
  field: number;
  name: string;
  mime: string;
  size: number;
};
export const fieldTypes = {
  file: "آپلود فایل",
  text: "متن کوتاه",
  textarea: "توضیحات",
  number: "عدد",
  select: "انتخاب از فهرست",
  checkbox: "تأییدیه",
};
export type Actor = "admin" | "customer";
export type Question = {
  label: string;
  kind: keyof typeof fieldTypes;
  required: boolean;
  options: string[];
};
export type Step = {
  action?: "payment" | "artwork";
  artwork?: {
    productionRole: string;
    designRole: string;
    aiFee: number;
    designFee: number;
  };
  roleKey?: string;
  rejectTo?: number;
  customerApproval?: boolean;
  smsEnabled?: boolean;
  smsText?: string;
  smsRequest?: string;
  smsApproved?: string;
  smsRejected?: string;
  title: string;
  actor: Actor;
  hint: string;
  fields: Question[];
};
export type RevisionRequest = {
  reviewer?: Actor;
  from: number;
  to: number;
  reason: string;
  at: string;
  entries: {
    index: number;
    completedAt: string;
    note?: string;
    reviewNote?: string;
    answers?: string[];
    files?: JourneyFile[];
  }[];
};
export type Journey = {
  history?: RevisionRequest[];
  sku: string;
  title: string;
  steps: (Step & {
    claim?: import("./types").TaskClaim;
    choice?: keyof typeof artLabels;
    processingAt?: string;
    submittedAt?: string;
    completedAt?: string;
    note?: string;
    reviewNote?: string;
    answers?: string[];
    files?: JourneyFile[];
  })[];
};
export const artLabels = {
  ready: "فایل آماده چاپ دارم",
  ai: "فایل دارم و بهبود کیفیت با هوش مصنوعی می‌خواهم",
  design: "فایل ندارم و طراحی می‌خواهم",
};
export function artworkStep(artwork: NonNullable<Step["artwork"]>): Step {
  return {
    action: "artwork",
    title: "فایل و طراحی",
    actor: "customer",
    hint: "فایل آماده پس از تأیید کارشناس بدون هزینه اضافی پذیرفته می‌شود. هزینه خدمات پس از آماده شدن خروجی به سفارش اضافه می‌شود.",
    artwork,
    fields: ["فایل اولیه", "طرح نهایی", "توضیحات مشتری"].map((label, i) => ({
      label,
      kind: i === 2 ? "textarea" : "file",
      required: false,
      options: [],
    })),
  };
}
export function paymentStep(): Step {
  return {
    action: "payment",
    title: "پرداخت سفارش",
    actor: "customer",
    hint: "مبلغ کل سفارش یک بار پرداخت می‌شود. پس از تأیید درگاه، مرحله بعد باز می‌شود.",
    fields: [],
  };
}
// One order has one total, even if several products use the payment action.
export function paymentStage(journeys?: Journey[]) {
  let state: "none" | "ready" | "paid" = "none";
  for (const job of journeys ?? []) {
    const payment = job.steps.find((s) => s.action === "payment");
    if (!payment) continue;
    if (payment.completedAt) {
      if (state === "none") state = "paid";
      continue;
    }
    if (job.steps.find((s) => !s.completedAt) !== payment) return "waiting";
    state = "ready";
  }
  return state;
}
export function customerJobs(journeys?: Journey[]) {
  const ready = paymentStage(journeys) === "ready";
  let shown = false;
  return (journeys ?? []).filter((job) => {
    const current = job.steps.find((s) => !s.completedAt);
    if (!current || responsible(current) !== "customer") return false;
    if (current.action !== "payment") return true;
    if (!ready || shown) return false;
    shown = true;
    return true;
  });
}
export function paymentJobSku(journeys?: Journey[]) {
  return customerJobs(journeys).find(
    (job) => job.steps.find((s) => !s.completedAt)?.action === "payment",
  )?.sku;
}
export const roleName = { admin: "مدیر", customer: "مشتری" };
// A submitted proof stays incomplete until its reviewer approves it.
export function productionBlocked(journeys?: Journey[]) {
  return (
    journeys?.some((job) => job.steps.some((step) => !step.completedAt)) ??
    false
  );
}
export function requiresApproval(step: Step) {
  return (
    step.action !== "payment" &&
    (step.actor === "customer" || step.customerApproval === true)
  );
}
export function responsible(step: Journey["steps"][number]): Actor {
  return step.submittedAt && !step.completedAt
    ? step.actor === "admin"
      ? "customer"
      : "admin"
    : step.actor;
}
export function needsAction(journeys: Journey[] | undefined, actor: Actor) {
  if (actor === "customer") return customerJobs(journeys).length > 0;
  return journeys?.some((j) => {
    const step = j.steps.find((s) => !s.completedAt);
    return !!step && responsible(step) === actor;
  });
}

export const defaultSms =
  "سفارش {order}، {product}؛ نوبت شما برای مرحله «{step}» است.";
export const smsDefaults = {
  smsText: defaultSms,
  smsRequest:
    "سفارش {order}، {product}؛ لطفاً مرحله «{step}» را بررسی و تأیید کنید.",
  smsApproved: "مرحله «{step}» از سفارش {order} تأیید شد.",
  smsRejected:
    "مرحله «{step}» از سفارش {order} رد شد. لطفاً توضیحات اصلاح را در سفارش ببینید.",
};
export const smsLabels = {
  smsText: "رسیدن نوبت",
  smsRequest: "درخواست تأیید",
  smsApproved: "تأیید شدن",
  smsRejected: "رد شدن",
};
export const tokens = ["{order}", "{product}", "{step}", "{round}"] as const;
export function renderSms(
  template: string,
  order: string,
  product: string,
  step: string,
  round: number,
  reason = "",
) {
  const values: Record<string, string> = {
    order,
    product: product.slice(0, 120),
    step,
    round: String(round + 1),
    reason: Array.from(reason).slice(0, 160).join(""),
  };
  return template.replace(
    /\{(order|product|step|round|reason)\}/g,
    (_, key: string) => values[key],
  );
}
export type Turn = {
  number: string;
  sku: string;
  product: string;
  title: string;
  round: number;
  index: number;
  returned: boolean;
};
export function turns(
  orders: { number: string; status: string; journeys?: Journey[] }[],
  actor: Actor,
  me?: Viewer,
): Turn[] {
  return orders.flatMap((o) =>
    o.status === "cancelled"
      ? []
      : (actor === "customer"
          ? customerJobs(o.journeys)
          : (o.journeys ?? [])
        ).flatMap((j) => {
          const index = j.steps.findIndex((s) => !s.completedAt);
          const step = j.steps[index];
          if (
            !step ||
            responsible(step) !== actor ||
            (me && !stepAccess(me, "journey", step.roleKey, true))
          )
            return [];
          return [
            {
              number: o.number,
              sku: j.sku,
              product: j.title,
              title: step.submittedAt
                ? "بررسی و تأیید " + step.title
                : step.title,
              index,
              round: j.history?.length ?? 0,
              returned: !step.submittedAt && j.history?.at(-1)?.to === index,
            },
          ];
        }),
  );
}

export function visibleJourneys(
  journeys?: Journey[],
  staff = false,
): Journey[] | undefined {
  return journeys?.map((j) => ({
    ...j,
    steps: j.steps.map(
      ({
        smsEnabled,
        claim,
        smsText,
        smsRequest,
        smsApproved,
        smsRejected,
        ...step
      }) => (staff && claim ? { ...step, claim } : step),
    ),
  }));
}
