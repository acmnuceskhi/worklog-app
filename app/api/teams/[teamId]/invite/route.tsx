import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { emailService } from "@/lib/email/service";
import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { validateRequest, teamInviteMultipleSchema } from "@/lib/validations";
import {
  getRateLimitIdentifier,
  checkRateLimit,
  handleApiError,
} from "@/lib/api-utils";
import { inviteLimiter } from "@/lib/rate-limit";
import { getInvitationActionUrls } from "@/lib/email/utils";
import {
  isAllowedEmailDomain,
  ALLOWED_EMAIL_DOMAINS,
} from "@/lib/config/email-domains";

interface ExistingTeamInvitation {
  id: string;
  email: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
  token: string | null;
  invitedAt: Date;
  expiresAt: Date | null;
  userId: string | null;
}

async function rollbackTeamInvitationState({
  previousInvitation,
  currentInvitationId,
}: {
  previousInvitation: ExistingTeamInvitation | null;
  currentInvitationId: string;
}) {
  if (previousInvitation) {
    await prisma.teamMember.update({
      where: { id: currentInvitationId },
      data: {
        status: previousInvitation.status,
        token: previousInvitation.token,
        invitedAt: previousInvitation.invitedAt,
        expiresAt: previousInvitation.expiresAt,
        userId: previousInvitation.userId,
      },
    });
    return;
  }

  // Keep the row in a retryable terminal state so future invite attempts can
  // re-use the same invitation id and deterministic idempotency key.
  await prisma.teamMember.update({
    where: { id: currentInvitationId },
    data: {
      status: "REJECTED",
      token: null,
      expiresAt: null,
    },
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string }> },
) {
  try {
    // Rate limiting — prevent email spam
    const identifier = await getRateLimitIdentifier();
    const rateLimitResponse = checkRateLimit(inviteLimiter, 10, identifier);
    if (rateLimitResponse) return rateLimitResponse;

    // Get current session
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { teamId } = await params;
    const validation = await validateRequest(request, teamInviteMultipleSchema);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const { emails } = validation.data;

    // Normalize and dedupe incoming emails so a single request cannot send
    // duplicate invitations to the same recipient.
    const normalizedEmails = Array.from(
      new Set(
        emails
          .map((email) => email.trim().toLowerCase())
          .filter((email) => email.length > 0),
      ),
    );

    if (normalizedEmails.length === 0) {
      return NextResponse.json(
        { error: "At least one valid email is required" },
        { status: 400 },
      );
    }

    // Validate email domains (university only)
    const invalidEmails = normalizedEmails.filter(
      (email) => !isAllowedEmailDomain(email),
    );
    if (invalidEmails.length > 0) {
      return NextResponse.json(
        {
          error: `All email addresses must be from a university domain (${ALLOWED_EMAIL_DOMAINS.join(" or ")})`,
          invalidEmails,
        },
        { status: 400 },
      );
    }

    // Check if user is the team owner
    const team = await prisma.team.findFirst({
      where: {
        id: teamId,
        ownerId: session.user.id,
      },
      include: {
        organization: true,
      },
    });

    if (!team) {
      return NextResponse.json(
        { error: "Team not found or you are not the owner" },
        { status: 404 },
      );
    }

    if (team.organizationWasDeleted) {
      return NextResponse.json(
        {
          error:
            "This team is read-only because its organization was deleted. Link it to a new organization first.",
        },
        { status: 403 },
      );
    }

    const results = [];
    const errors = [];

    // Batch: look up all users and existing member rows at once.
    const existingUsers = await prisma.user.findMany({
      where: { email: { in: normalizedEmails } },
    });
    const existingTeamMembers = await prisma.teamMember.findMany({
      where: {
        teamId,
        email: { in: normalizedEmails },
      },
      select: {
        id: true,
        email: true,
        status: true,
        token: true,
        invitedAt: true,
        expiresAt: true,
        userId: true,
      },
    });
    const userByEmail = new Map(
      existingUsers
        .filter((u): u is typeof u & { email: string } => u.email !== null)
        .map((u) => [u.email, u]),
    );
    const teamMembershipByEmail = new Map(
      existingTeamMembers.map((member) => [member.email, member.status]),
    );
    const existingInvitationByEmail = new Map(
      existingTeamMembers.map((member) => [member.email, member]),
    );

    // Process each email invitation
    for (const email of normalizedEmails) {
      const previousInvitation = existingInvitationByEmail.get(email) ?? null;
      let currentInvitationId: string | null = null;

      try {
        // Prevent self-invitation
        if (
          session.user.email &&
          email.toLowerCase() === session.user.email.toLowerCase()
        ) {
          results.push({
            email,
            status: "skipped",
            reason:
              "Unable to invite yourself — you are already the team owner",
          });
          continue;
        }

        const existingMemberStatus = teamMembershipByEmail.get(email);

        // Skip if an invite is already pending to avoid duplicate sends.
        if (existingMemberStatus === "PENDING") {
          results.push({
            email,
            status: "skipped",
            reason: "A pending invitation already exists for this email",
          });
          continue;
        }

        // Skip if recipient is already an accepted member.
        if (existingMemberStatus === "ACCEPTED") {
          results.push({
            email,
            status: "skipped",
            reason: "User is already a team member",
          });
          continue;
        }

        const user = userByEmail.get(email) ?? null;

        // Generate secure token for invitation
        const token = randomBytes(32).toString("hex");
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

        // Create or update TeamMember record
        const teamMember = await prisma.teamMember.upsert({
          where: {
            teamId_email: {
              teamId,
              email,
            },
          },
          update: {
            status: "PENDING",
            invitedAt: new Date(),
            token, // Update token for re-invites
            expiresAt, // Refresh expiry on re-invite
          },
          create: {
            teamId,
            userId: user?.id,
            email,
            token,
            status: "PENDING",
            invitedAt: new Date(),
            expiresAt,
          },
        });
        currentInvitationId = teamMember.id;

        // Generate canonical accept/reject URLs for emails
        const { acceptUrl, rejectUrl } = getInvitationActionUrls(token);

        // Send invitation email using standardized service
        const emailResult = await emailService.sendTeamInvitation({
          teamName: team.name,
          inviterName: session.user.name || session.user.email || "Team Owner",
          acceptUrl,
          rejectUrl,
          expiresAt, // use already-computed expiry
          recipientEmail: email,
          recipientName: user?.name ?? undefined,
          organizationName: team.organization?.name,
          inviterEmail: session.user.email ?? undefined,
          // Deterministic per invitation row: retries of the same logical send
          // use the same key and avoid duplicate provider-level sends.
          idempotencyToken: `team-invite-${teamMember.id}`,
        });

        if (!emailResult.success) {
          try {
            await rollbackTeamInvitationState({
              previousInvitation,
              currentInvitationId: teamMember.id,
            });
          } catch (rollbackError) {
            console.error(
              `Failed to rollback invitation state for ${email}:`,
              rollbackError,
            );
          }

          console.error("Failed to send invitation email:", emailResult.error);
          const errorMessage = emailResult.error || "Email sending failed";

          results.push({
            email,
            status: "failed",
            error: errorMessage,
          });

          errors.push({
            email,
            error: errorMessage,
          });
          continue; // Skip to next email
        }

        results.push({
          email,
          status: "sent",
          teamMemberId: teamMember.id,
          emailId: emailResult.emailId,
        });
      } catch (error) {
        if (currentInvitationId) {
          try {
            await rollbackTeamInvitationState({
              previousInvitation,
              currentInvitationId,
            });
          } catch (rollbackError) {
            console.error(
              `Failed to rollback invitation state for ${email}:`,
              rollbackError,
            );
          }
        }

        console.error(`Failed to invite ${email}:`, error);
        const errorMessage = "Failed to process invitation";
        results.push({
          email,
          status: "failed",
          error: errorMessage,
        });
        errors.push({
          email,
          error: errorMessage,
        });
      }
    }

    const sentCount = results.filter((r) => r.status === "sent").length;
    const skippedCount = results.filter((r) => r.status === "skipped").length;
    const failedCount = results.filter((r) => r.status === "failed").length;

    return NextResponse.json({
      success: sentCount > 0,
      invited: sentCount,
      skipped: skippedCount,
      failed: failedCount,
      message: `Invitations processed: ${sentCount} sent, ${skippedCount} skipped, ${failedCount} failed`,
      results,
      errors: failedCount > 0 ? errors : undefined,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
