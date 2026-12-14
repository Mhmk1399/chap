import { cart, endpoint, input } from "@/lib/shop";
export function GET() {
  return endpoint(() => cart("read"));
}
export function POST(req: Request) {
  return endpoint(async () => cart("add", (await input(req)).sku));
}
export function DELETE(req: Request) {
  return endpoint(async () => cart("remove", (await input(req)).sku));
}
