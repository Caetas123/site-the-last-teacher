import { handle } from "@/server/support";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(request, ["support", "reports", (await context.params).id, "complete"]);
}
