import { accountAction, getAccount, history } from "@/lib/account";
import { endpoint, input } from "@/lib/http";
export function GET() {
  return endpoint(async () => history(await getAccount()));
}
export function POST(request: Request) {
  return endpoint(async () => accountAction(await input(request)));
}
