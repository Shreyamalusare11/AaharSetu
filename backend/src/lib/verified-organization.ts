import type { OrganizationType, UserRole } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";

export async function getVerifiedOrganization(userId: string, role: UserRole, type: OrganizationType) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, status: true, organization: { select: { id: true, type: true, status: true } } },
  });
  if (!user || user.status !== "ACTIVE" || user.role !== role || !user.organization ||
      user.organization.type !== type || user.organization.status !== "VERIFIED") return null;
  return { userId: user.id, organizationId: user.organization.id };
}
