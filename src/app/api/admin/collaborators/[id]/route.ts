import { updateCollaborator } from "@/server/team";

export const runtime = "nodejs";
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return updateCollaborator(request, (await params).id);
}
