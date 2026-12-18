import { handle } from "@/server/support";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(request, ["admin", "reports", (await context.params).id]);
}
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(request, ["admin", "reports", (await context.params).id]);
}
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(request, ["admin", "reports", (await context.params).id]);
}
