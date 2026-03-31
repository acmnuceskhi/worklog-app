-- Track in-flight co-owner promotion requests while preserving accepted leader access.
ALTER TABLE "organization_invitations"
ADD COLUMN "pending_role" "OrganizationInvitationRole";

CREATE INDEX "organization_invitations_pending_role_idx"
ON "organization_invitations"("pending_role");
