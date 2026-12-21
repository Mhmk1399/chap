import { journeyInput, journeyDownload } from "@/lib/journey-files";
import { endpoint, Problem } from "@/lib/http";
import { getAccount } from "@/lib/account";
import { guestOwner } from "@/lib/guest";
import { completeStep } from "@/lib/journey-store";
export function POST(req: Request) {
  return endpoint(async () => {
    const owner = (await getAccount())?.key ?? (await guestOwner());
    if (!owner) throw new Problem("سفارش در دسترس نیست.", 401);
    const { data, uploads } = await journeyInput(req);
    return completeStep(data, { actor: "customer", owner }, uploads);
  });
}
export function GET(req: Request) {
  return endpoint(async () => {
    const owner = (await getAccount())?.key ?? (await guestOwner());
    if (!owner) throw new Problem("سفارش در دسترس نیست.", 401);
    return journeyDownload(req, { actor: "customer", owner });
  });
}
