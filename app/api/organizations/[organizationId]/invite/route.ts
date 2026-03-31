import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { emailService } from "@/lib/email/service";
import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import {
  validateRequest,
  organizationInviteMultipleSchema,
} from "@/lib/validations";
import {
  getRateLimitIdentifier,
  checkRateLimit,
  handleApiError,
} from "@/lib/api-utils";
import { inviteLimiter } from "@/lib/rate-limit";
import {
  isAllowedEmailDomain,
  ALLOWED_EMAIL_DOMAINS,
} from "@/lib/config/email-domains";
import { getInvitationActionUrls } from "@/lib/email/utils";

interface ExistingOrganizationInvitation {
  id: string;
  email: string;
  role: "LEADER" | "CO_OWNER";
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
  token: string | null;
  invitedAt: Date;
  expiresAt: Date | null;
  userId: string | null;
}

async function rollbackOrganizationInvitationState({
  previousInvitation,
  currentInvitationId,
}: {
  previousInvitation: ExistingOrganizationInvitation | null;
  currentInvitationId: string;
}) {
  if (previousInvitation) {
    await prisma.organizationInvitation.update({
      where: { id: currentInvitationId },
      data: {
        role: previousInvitation.role,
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
  await prisma.organizationInvitation.update({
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
  { params }: { params: Promise<{ organizationId: string }> },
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

    const { organizationId } = await params;
    const validation = await validateRequest(
      request,
      organizationInviteMultipleSchema,
    );
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const { emails, inviteType = "LEADER" } = validation.data;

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

    // Check if user is the organization owner or an accepted co-owner.
    // Leaders can link teams to orgs but cannot manage org-level invitations.
    const organization = await prisma.organization.findFirst({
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
      select: {
        id: true,
        name: true,
        ownerId: true,
      },
    });

    if (!organization) {
      return NextResponse.json(
        { error: "Organization not found or access denied" },
        { status: 403 },
      );
    }

    const isOriginalOwner = organization.ownerId === session.user.id;

    // Only the original organization owner can invite co-owners.
    if (inviteType === "CO_OWNER" && !isOriginalOwner) {
      return NextResponse.json(
        {
          error:
            "Only the original organization owner can send co-owner invitations",
        },
        { status: 403 },
      );
    }

    // Batch: look up all users and existing invitation rows at once.
    const [allExistingUsers, allExistingInvitations] = await Promise.all([
      prisma.user.findMany({
        where: { email: { in: normalizedEmails } },
      }),
      prisma.organizationInvitation.findMany({
        where: {
          organizationId,
          email: { in: normalizedEmails },
        },
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          token: true,
          invitedAt: true,
          expiresAt: true,
          userId: true,
        },
      }),
    ]);
    const userByEmail = new Map(
      allExistingUsers
        .filter((u): u is typeof u & { email: string } => u.email !== null)
        .map((u) => [u.email, u]),
    );
    const existingInvitationByEmail = new Map(
      allExistingInvitations.map((inv) => [inv.email, inv]),
    );

    // Process each email invitation
    const results = [];
    for (const email of normalizedEmails) {
      const previousInvitation = existingInvitationByEmail.get(email) ?? null;
      let currentInvitationId: string | null = null;

      try {
        // Prevent self-invitation — owner cannot invite themselves
        if (
          session.user.email &&
          email.toLowerCase() === session.user.email.toLowerCase()
        ) {
          results.push({
            email,
            status: "skipped",
            reason: `Unable to invite yourself — you are already the organization ${inviteType === "CO_OWNER" ? "owner" : "member"}`,
          });
          continue;
        }

        const existingUser = userByEmail.get(email) ?? null;

        // Check if user is already the organization owner
        if (existingUser && existingUser.id === organization.ownerId) {
          results.push({
            email,
            status: "skipped",
            reason: "User is already the organization owner",
          });
          continue;
        }

        const existingInviteStatus = previousInvitation?.status;
        const existingInviteRole = previousInvitation?.role;
        const isPendingLeaderInvite =
          existingInviteStatus === "PENDING" && existingInviteRole === "LEADER";
        const canUpgradePendingLeaderToCoOwner =
          inviteType === "CO_OWNER" && isPendingLeaderInvite;

        // Skip if an invitation is already pending to avoid duplicate sends.
        // Exception: original owner can upgrade a pending LEADER invite to CO_OWNER.
        if (
          existingInviteStatus === "PENDING" &&
          !canUpgradePendingLeaderToCoOwner
        ) {
          results.push({
            email,
            status: "skipped",
            reason:
              inviteType === "CO_OWNER" && existingInviteRole === "CO_OWNER"
                ? "A pending co-owner invitation already exists for this email"
                : "A pending invitation already exists for this email",
          });
          continue;
        }

        // Skip if already accepted with equivalent or stronger role.
        if (existingInviteStatus === "ACCEPTED") {
          if (existingInviteRole === "CO_OWNER") {
            results.push({
              email,
              status: "skipped",
              reason: "User is already a co-owner",
            });
            continue;
          }

          if (inviteType === "LEADER") {
            results.push({
              email,
              status: "skipped",
              reason: "User already has organization access",
            });
            continue;
          }
        }

        // Generate secure token
        const token = randomBytes(32).toString("hex");
        const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // 14 days for org invites

        // Upsert: creates new invitation or refreshes token on re-invite
        const invitation = await prisma.organizationInvitation.upsert({
          where: {
            organizationId_email: { organizationId, email },
          },
          update: {
            token,
            role: inviteType,
            status: "PENDING",
            joinedAt: null,
            invitedAt: new Date(),
            expiresAt,
            userId: existingUser?.id ?? previousInvitation?.userId ?? null,
          },
          create: {
            organizationId,
            userId: existingUser?.id,
            email,
            token,
            role: inviteType,
            status: "PENDING",
            expiresAt,
          },
        });
        currentInvitationId = invitation.id;

        // Send invitation email using canonical app URL links.
        const { acceptUrl, rejectUrl } = getInvitationActionUrls(token);

        if (inviteType === "CO_OWNER") {
          const emailResult =
            await emailService.sendOrganizationOwnerInvitation({
              recipientEmail: email,
              organizationName: organization.name,
              inviterName: session.user.name || "Organization Owner",
              inviterEmail: session.user.email ?? undefined,
              acceptUrl,
              rejectUrl,
              expiresAt,
              // Deterministic per invitation row: retries of the same logical
              // send use the same key and avoid duplicate provider-level sends.
              idempotencyToken: `org-invite-co-owner-${invitation.id}`,
            });

          if (!emailResult.success) {
            try {
              await rollbackOrganizationInvitationState({
                previousInvitation,
                currentInvitationId: invitation.id,
              });
            } catch (rollbackError) {
              console.error(
                `Failed to rollback invitation state for ${email}:`,
                rollbackError,
              );
            }

            const errorMessage = emailResult.error || "Email sending failed";
            results.push({
              email,
              status: "failed",
              error: errorMessage,
            });
            continue;
          }
        } else {
          const emailResult = await emailService.sendOrganizationInvitation({
            recipientEmail: email,
            organizationName: organization.name,
            inviterName: session.user.name || "Organization Owner",
            inviterEmail: session.user.email ?? undefined,
            acceptUrl,
            rejectUrl,
            expiresAt,
            // Deterministic per invitation row: retries of the same logical
            // send use the same key and avoid duplicate provider-level sends.
            idempotencyToken: `org-invite-leader-${invitation.id}`,
          });

          if (!emailResult.success) {
            try {
              await rollbackOrganizationInvitationState({
                previousInvitation,
                currentInvitationId: invitation.id,
              });
            } catch (rollbackError) {
              console.error(
                `Failed to rollback invitation state for ${email}:`,
                rollbackError,
              );
            }

            const errorMessage = emailResult.error || "Email sending failed";
            results.push({
              email,
              status: "failed",
              error: errorMessage,
            });
            continue;
          }
        }

        results.push({
          email,
          status: "sent",
          invitationId: invitation.id,
        });
      } catch (error) {
        if (currentInvitationId) {
          try {
            await rollbackOrganizationInvitationState({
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

        console.error(`Failed to send invitation to ${email}:`, error);
        results.push({
          email,
          status: "failed",
          error: "Failed to process invitation",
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
    });
  } catch (error) {
    return handleApiError(error);
  }
}
