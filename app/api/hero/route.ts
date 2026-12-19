import { endpoint, Problem } from "@/lib/http";
import { readHero, readPoster } from "@/lib/hero-store";

export function GET(req: Request) {
  return endpoint(async () => {
    const version = new URL(req.url).searchParams.get("image");
    if (version === null) return readHero();
    const poster = await readPoster(version);
    if (!poster) throw new Problem("پوستر یافت نشد.", 404);
    return new Response(new Uint8Array(poster), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
