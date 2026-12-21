import { Role, User } from "@/models/user";
import { Order } from "@/models/order";
import {
  responsible,
  turns,
  renderSms,
  smsDefaults,
  type Actor,
} from "./journey";
import { journeySmsConfigured, sendJourneySms } from "./gateways";
import type { JourneyAccess } from "./journey-files";

export async function activeTurns(access: JourneyAccess) {
  const orders = await Order.find(
    {
      ...(access.actor === "customer" ? { owner: access.owner } : {}),
      status: { $ne: "cancelled" },
      "journeys.0": { $exists: true },
    },
    "number status journeys.sku journeys.title journeys.steps.title journeys.steps.actor journeys.steps.completedAt journeys.steps.submittedAt journeys.history.to",
  )
    .sort({ updatedAt: -1 })
    .lean();
  return turns(orders, access.actor);
}
async function staffPhones() {
  const roles = await Role.distinct("key", { "permissions.orders": "write" });
  const records = await User.find(
    {
      active: true,
      phone: /^09\d{9}$/,
      $or: [
        { role: "superadmin" },
        { role: "admin", "permissions.orders": "write" },
        {
          role: {
            $in: roles.filter(
              (key) => !["admin", "user", "superadmin"].includes(key),
            ),
          },
        },
      ],
    },
    "phone",
  ).lean();
  return Array.from(new Set(records.map((r) => r.phone!)));
}
// Only the writer that won the order revision may notify the new turn.
export async function notifyTurn(
  number: string,
  revision: number,
  sku?: string,
  outcome?: { index: number; kind: "approved" | "rejected"; reason?: string },
) {
  if (!journeySmsConfigured()) return;
  try {
    const order = await Order.findOne(
      { number, revision, status: { $ne: "cancelled" } },
      "journeys customer.phone",
    ).lean();
    if (!order) return;
    let staff: Promise<string[]> | undefined;
    await Promise.all(
      (order.journeys ?? [])
        .filter((j) => sku === undefined || sku === j.sku)
        .map(async (j) => {
          const current = j.steps.find((s) => !s.completedAt);
          const source = outcome && j.steps[outcome.index];
          const round = j.history?.length ?? 0;
          const messages = new Map<Actor, string[]>();
          function add(actor: Actor, message: string) {
            const list = messages.get(actor) ?? [];
            if (!list.includes(message)) list.push(message);
            messages.set(actor, list);
          }
          if (source?.smsEnabled && outcome) {
            const rejected = outcome.kind === "rejected";
            const key = rejected ? "smsRejected" : "smsApproved";
            // A conditional return may target an earlier step owned by a different actor.
            const recipient =
              rejected && current
                ? current.actor
                : source.submittedAt
                  ? source.actor
                  : source.actor === "admin"
                    ? "customer"
                    : "admin";
            add(
              recipient,
              renderSms(
                source[key] || smsDefaults[key],
                number,
                j.title,
                source.title,
                rejected ? Math.max(0, round - 1) : round,
                outcome.reason,
              ),
            );
          }
          if (
            current?.smsEnabled &&
            !(outcome?.kind === "rejected" && source?.smsEnabled)
          ) {
            const key = current.submittedAt ? "smsRequest" : "smsText";
            add(
              responsible(current),
              renderSms(
                current[key] || smsDefaults[key],
                number,
                j.title,
                current.title,
                round,
              ),
            );
          }
          await Promise.all(
            [...messages].map(async ([actor, lines]) => {
              const phones =
                actor === "customer"
                  ? [order.customer.phone]
                  : await (staff ??= staffPhones());
              if (!phones.length) {
                console.warn("No order manager phone for SMS", number);
                return;
              }
              for (let i = 0; i < phones.length; i += 100)
                await sendJourneySms(
                  phones.slice(i, i + 100),
                  lines.join("\n"),
                );
            }),
          );
        }),
    );
  } catch {
    console.warn("Journey SMS failed", number, revision);
  }
}
