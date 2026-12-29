import { endpoint, input } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { forbidden } from "@/lib/access";
import { stepRoles, takeTask, workQueue } from "@/lib/work";
export function POST(req: Request) {
  return endpoint(async () => {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    const me = await requireAdmin();
    return takeTask(await input(req), me);
  });
}
export function GET() {
  return endpoint(async () => {
    const me = await requireAdmin();
    return workQueue(me, await stepRoles());
  });
}
