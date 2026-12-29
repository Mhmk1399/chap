import { journeyInput, journeyDownload } from "@/lib/journey-files";
import { endpoint } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { forbidden } from "@/lib/access";
import { completeStep } from "@/lib/journey-store";
export function POST(req: Request) {
  return endpoint(async () => {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    const viewer = await requireAdmin();
    if (
      viewer.permissions.orders !== "write" &&
      viewer.permissions.tasks !== "write"
    )
      forbidden();
    const { data, uploads } = await journeyInput(req);
    return completeStep(data, { actor: "admin", viewer }, uploads);
  });
}
export function GET(req: Request) {
  return endpoint(async () => {
    const viewer = await requireAdmin();
    if (
      viewer.permissions.orders === "none" &&
      viewer.permissions.tasks === "none"
    )
      forbidden();
    return journeyDownload(req, { actor: "admin", viewer });
  });
}
