import { requireAdmin } from "@/lib/admin-auth";
import { endpoint, Problem } from "@/lib/http";

export function GET() {
  return endpoint(async () => {
    try {
      await requireAdmin();
      return { management: true };
    } catch (error) {
      if (error instanceof Problem && error.status === 401)
        return { management: false };
      throw error;
    }
  });
}
