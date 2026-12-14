import { readImage } from "@/lib/read-image";
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return readImage(request, (await context.params).id, false);
}
