import { endpoint, Problem } from "@/lib/http";
import { getAccount } from "@/lib/account";
import { guestOwner } from "@/lib/guest";
import { activeTurns } from "@/lib/journey-notifications";
export function GET() {
  return endpoint(async () => {
    const owner = (await getAccount())?.key ?? (await guestOwner());
    if (!owner) throw new Problem("وارد حساب شوید.", 401);
    return activeTurns({ actor: "customer", owner });
  });
}
