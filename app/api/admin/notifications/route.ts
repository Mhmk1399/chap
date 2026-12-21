import { endpoint } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { writable } from "@/lib/access";
import { activeTurns } from "@/lib/journey-notifications";
export function GET() {
  return endpoint(async () => {
    writable(await requireAdmin(), "orders");
    return activeTurns({ actor: "admin" });
  });
}
