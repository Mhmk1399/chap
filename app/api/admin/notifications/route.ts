import { endpoint } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { writable } from "@/lib/access";
import { activeTurns } from "@/lib/journey-notifications";
export function GET() {
  return endpoint(async () => {
    const viewer = await requireAdmin();
    writable(viewer, "orders");
    return activeTurns({ actor: "admin", viewer });
  });
}
