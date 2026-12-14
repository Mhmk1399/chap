import { checkout, endpoint, input } from "@/lib/shop";
export function POST(req: Request) {
  return endpoint(async () => checkout(await input(req)));
}
