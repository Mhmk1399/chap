import { endpoint, input } from "@/lib/http";
import { startPayment } from "@/lib/payment";
export function POST(request: Request) {
  return endpoint(async () => startPayment((await input(request)).number));
}
