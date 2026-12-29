import { endpoint, input } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { forbidden } from "@/lib/access";
import { advanceProduction } from "@/lib/production";
export function POST(req: Request) {
  return endpoint(async () => {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    const me = await requireAdmin();
    if (
      me.permissions.production !== "write" &&
      me.permissions.tasks !== "write"
    )
      forbidden();
    return advanceProduction(await input(req), me.name, me);
  });
}
