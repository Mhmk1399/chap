import { connect } from "./db";
export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export async function endpoint(action: () => Promise<unknown>) {
  try {
    await connect();
    const result = await action();
    if (result instanceof Response) return result;
    return Response.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof Problem)
      return Response.json({ error: e.message }, { status: e.status });
    console.error(
      "Shop request failed",
      e instanceof Error ? e.name : "Unknown",
    );
    return Response.json(
      { error: "ارتباط با فروشگاه برقرار نشد. دوباره تلاش کنید." },
      { status: 503 },
    );
  }
}

export async function input(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new Problem("فرمت درخواست نامعتبر است.", 415);
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Problem("درخواست نامعتبر است.");
  return data as Record<string, unknown>;
}
