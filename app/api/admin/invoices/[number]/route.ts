import { endpoint, Problem } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { writable, forbidden } from "@/lib/access";
import { type Context, issue, downloadInvoice } from "@/lib/invoices";
export function POST(req: Request, { params }: Context) {
  return endpoint(async () => {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    writable(await requireAdmin(), "orders");
    if (req.headers.get("content-type") !== "application/json")
      throw new Problem("درخواست نامعتبر است.", 415);
    return issue((await params).number);
  });
}
export function GET(_: Request, { params }: Context) {
  return endpoint(async () => {
    if ((await requireAdmin()).permissions.orders === "none")
      throw new Problem("دسترسی ندارید.", 403);
    return downloadInvoice((await params).number, null);
  });
}
