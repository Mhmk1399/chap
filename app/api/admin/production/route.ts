import { endpoint, input } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { writable, forbidden } from "@/lib/access";
import { advanceProduction } from "@/lib/production";
export function POST(req: Request) {
  return endpoint(async () => {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    const me = await requireAdmin();
    writable(me, "orders");
    return advanceProduction(await input(req), me.name);
  });
}
