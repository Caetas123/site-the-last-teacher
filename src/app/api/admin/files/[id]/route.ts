import { handle } from "@/server/support";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(request, ["admin", "files", (await context.params).id]);
}
