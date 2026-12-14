import { endpoint, input, Problem } from "@/lib/shop";
import { login, logout, requireAdmin } from "@/lib/admin-auth";
import { overview, mutate } from "@/lib/admin";
export function GET() {
  return endpoint(async () => overview(await requireAdmin()));
}
export function POST(request: Request) {
  return endpoint(async () => {
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== request.headers.get("host"))
      throw new Problem("مبدأ مجاز نیست.", 403);
    const data = await input(request);
    if (data.action === "logout") {
      await logout();
      return { ok: true };
    }
    if (data.action === "login")
      return overview(await login(data.username ?? "admin", data.password));
    const me = await requireAdmin();
    await mutate(data, me);
    return overview(me);
  });
}
