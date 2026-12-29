import { endpoint, input, Problem } from "@/lib/http";
import { requireAdmin } from "@/lib/admin-auth";
import { forbidden } from "@/lib/access";
import { getSeller, saveSeller, previewSeller } from "@/lib/seller";
async function authorize(write = false) {
  const level = (await requireAdmin()).permissions.seller;
  if (level === "none" || (write && level !== "write")) forbidden();
}
export function GET() {
  return endpoint(async () => {
    await authorize();
    return { seller: await getSeller() };
  });
}
export function POST(req: Request) {
  return endpoint(async () => {
    await authorize(true);
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) forbidden();
    if (Number(req.headers.get("content-length")) > 2900000)
      throw new Problem("حجم لوگو زیاد است.", 413);
    const data = await input(req);
    if (new URL(req.url).searchParams.has("preview")) {
      const { sampleInvoice } = await import("@/lib/invoice-pdf");
      const pdf = await sampleInvoice(await previewSeller(data));
      return new Response(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Cache-Control": "private, no-store",
          "Content-Disposition": 'inline; filename="preview.pdf"',
        },
      });
    }
    return { seller: await saveSeller(data) };
  });
}
