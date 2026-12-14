import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  jsonError,
  requireClientId,
} from "@/lib/api/http";
import { assertClientAccess, requireSessionUser } from "@/lib/auth/session";

type RouteParams = { params: Promise<{ id: string }> };

/** Delete is scoped by clientId; another tenant's pattern is a 404. */
export async function DELETE(
  request: Request,
  { params }: RouteParams,
): Promise<Response> {
  try {
    const user = await requireSessionUser();
    const clientId = requireClientId(request);
    if (clientId instanceof Response) return clientId;
    await assertClientAccess(user.id, clientId);

    const { id } = await params;

    const deleted = await prisma.winningPattern.deleteMany({
      where: { id, clientId },
    });

    if (deleted.count === 0) {
      return jsonError("Winning pattern tidak ditemukan untuk client ini", 404);
    }

    return Response.json({ deleted: true, id });
  } catch (error) {
    return handleRouteError(error);
  }
}
