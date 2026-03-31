-- Add explicit organization invitation role to separate LEADER vs CO_OWNER permissions.
CREATE TYPE "OrganizationInvitationRole" AS ENUM ('LEADER', 'CO_OWNER');

ALTER TABLE "organization_invitations"
ADD COLUMN "role" "OrganizationInvitationRole" NOT NULL DEFAULT 'LEADER';

CREATE INDEX "organization_invitations_role_idx"
ON "organization_invitations"("role");

CREATE INDEX "organization_invitations_organization_id_role_status_idx"
ON "organization_invitations"("organization_id", "role", "status");
