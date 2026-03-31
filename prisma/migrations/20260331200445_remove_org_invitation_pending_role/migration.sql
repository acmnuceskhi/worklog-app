/*
  Warnings:

  - You are about to drop the column `pending_role` on the `organization_invitations` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "organization_invitations_pending_role_idx";

-- AlterTable
ALTER TABLE "organization_invitations" DROP COLUMN "pending_role";
