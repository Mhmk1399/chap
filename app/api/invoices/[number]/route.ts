import { endpoint, Problem } from "@/lib/http";
import { getAccount } from "@/lib/account";
import { guestOwner } from "@/lib/guest";
import { type Context, downloadInvoice } from "@/lib/invoices";
export function GET(_: Request, { params }: Context) {
  return endpoint(async () => {
    const owner = (await getAccount())?.key ?? (await guestOwner());
    if (!owner) throw new Problem("سفارش در دسترس نیست.", 404);
    return downloadInvoice((await params).number, owner);
  });
}
