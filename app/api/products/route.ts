import { endpoint, listings } from "@/lib/shop";
export function GET() {
  return endpoint(async () => ({ products: await listings(true) }));
}
