import { handle } from "@/server/support";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return handle(request, ["admin", "reports"]);
}
