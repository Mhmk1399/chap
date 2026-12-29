import { getAccount } from "@/lib/account";
import { guestOwner } from "@/lib/guest";
import { stepComments } from "@/lib/step-comments";
import { endpoint, input, Problem } from "@/lib/http";
import { forbidden } from "@/lib/access";
export function POST(req: Request) {
  return endpoint(async () => {
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    const owner = (await getAccount())?.key ?? (await guestOwner());
    if (!owner) throw new Problem("ابتدا وارد حساب شوید.", 401);
    return stepComments(await input(req), { owner });
  });
}
