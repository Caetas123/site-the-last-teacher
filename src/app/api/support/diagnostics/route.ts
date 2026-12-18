import { handle } from "@/server/support";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handle(request, ["support", "diagnostics"]);
}
