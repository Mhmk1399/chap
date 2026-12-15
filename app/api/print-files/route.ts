import { attachment } from "@/lib/print-files";
import { endpoint } from "@/lib/http";
export function POST(request: Request) {
  return endpoint(() => attachment(request));
}
export function DELETE(request: Request) {
  return endpoint(() => attachment(request));
}
