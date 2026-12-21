import { journeyInput, journeyDownload } from "@/lib/journey-files";
import { endpoint } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { writable, forbidden } from "@/lib/access";
import { completeStep } from "@/lib/journey-store";
export function POST(req: Request) {
  return endpoint(async () => {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    writable(await requireAdmin(), "orders");
    const { data, uploads } = await journeyInput(req);
    return completeStep(data, { actor: "admin" }, uploads);
  });
}
export function GET(req: Request) {
  return endpoint(async () => {
    if ((await requireAdmin()).permissions.orders === "none") forbidden();
    return journeyDownload(req, { actor: "admin" });
  });
}
