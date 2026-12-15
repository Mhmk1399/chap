import { connect } from "@/lib/db";
import { gateway } from "@/lib/gateways";
import { verifyPayment } from "@/lib/payment";
export async function GET(request: Request) {
  const config = gateway();
  if (!config) return new Response(null, { status: 404 });
  const params = new URL(request.url).searchParams;
  let result = "failed";
  try {
    await connect();
    if (
      params.get("Status") === "OK" &&
      (await verifyPayment(params.get("Authority") ?? ""))
    )
      result = "success";
  } catch {
    result = "unknown";
  }
  return Response.redirect(config.origin + "/account?payment=" + result, 303);
}
