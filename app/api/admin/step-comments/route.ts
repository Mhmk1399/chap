import { requireAdmin } from "@/lib/admin-auth";
import { stepComments } from "@/lib/step-comments";
import { endpoint, input } from "@/lib/http";
import { forbidden } from "@/lib/access";
export function POST(req: Request) {
  return endpoint(async () => {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    const me = await requireAdmin();
    return stepComments(await input(req), { me });
  });
}
