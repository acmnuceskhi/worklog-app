import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";

export async function DELETE(
  _request: NextRequest,
  {
    params,
  }: { params: Promise<{ organizationId: string; invitationId: string }> },
) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { organizationId, invitationId } = await params;

    // Parallel: verify org access + find invitation simultaneously
    const [organization, invitation] = await Promise.all([
      prisma.organization.findFirst({
        where: {
          id: organizationId,
          OR: [
            { ownerId: session.user.id },
            {
              invitations: {
                some: {
                  userId: session.user.id,
                  status: "ACCEPTED",
                  role: "CO_OWNER",
                },
              },
            },
          ],
        },
      }),
      prisma.organizationInvitation.findFirst({
        where: {
          id: invitationId,
          organizationId,
        },
      }),
    ]);

    if (!organization) {
      return NextResponse.json(
        { error: "Organization not found or access denied" },
        { status: 403 },
      );
    }

    if (!invitation) {
      return NextResponse.json(
        { error: "Invitation not found" },
        { status: 404 },
      );
    }

    // Only allow revoking PENDING invitations
    if (invitation.status !== "PENDING") {
      return NextResponse.json(
        {
          error: `Cannot revoke invitation with status "${invitation.status}". Only PENDING invitations can be revoked.`,
        },
        { status: 400 },
      );
    }

    // Delete the invitation
    await prisma.organizationInvitation.delete({
      where: { id: invitationId },
    });

    return NextResponse.json({
      success: true,
      message: "Invitation revoked successfully",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
