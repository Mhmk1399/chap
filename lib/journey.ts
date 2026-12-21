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
    answers?: string[];
    files?: JourneyFile[];
  }[];
};
export type Journey = {
  history?: RevisionRequest[];
  sku: string;
  title: string;
  steps: (Step & {
    submittedAt?: string;
    completedAt?: string;
    answers?: string[];
    files?: JourneyFile[];
  })[];
};
export const roleName = { admin: "مدیر", customer: "مشتری" };
export function requiresApproval(step: Step) {
  return step.actor === "customer" || step.customerApproval === true;
}
export function responsible(step: Journey["steps"][number]): Actor {
  return step.submittedAt && !step.completedAt
    ? step.actor === "admin"
      ? "customer"
      : "admin"
    : step.actor;
}
export function needsAction(journeys: Journey[] | undefined, actor: Actor) {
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
): Turn[] {
  return orders.flatMap((o) =>
    o.status === "cancelled"
      ? []
      : (o.journeys ?? []).flatMap((j) => {
          const index = j.steps.findIndex((s) => !s.completedAt);
          const step = j.steps[index];
          if (!step || responsible(step) !== actor) return [];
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

export function visibleJourneys(journeys?: Journey[]) {
  return journeys?.map((j) => ({
    ...j,
    steps: j.steps.map(
      ({
        smsEnabled,
        smsText,
        smsRequest,
        smsApproved,
        smsRejected,
        ...step
      }) => step,
    ),
  }));
}
