import { handle } from "@/server/support";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(request, ["fixture", (await context.params).id]);
}
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(request, ["fixture", (await context.params).id]);
}
