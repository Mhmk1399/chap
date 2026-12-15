import { download } from "@/lib/print-files";
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return download((await context.params).id, false);
}
