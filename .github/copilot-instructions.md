# Worklog App - AI Coding Guidelines

This file is the stable, authoritative source for repo conventions, architecture, and non-obvious rules that should not change often.

Use `CLAUDE.md` for the current working state, recent edits, active priorities, and any temporary notes.

## Project Overview

Worklog App is a hierarchical worklog tracking system for organizations, teams, and members.

- Three-tier hierarchy: Organization Owner → Team Owner → Team Member
- Google OAuth is the primary auth path and is restricted to `@nu.edu.pk` and `@isb.nu.edu.pk`
- GitHub OAuth exists in `lib/auth.ts` but is currently disabled
- Organizations manage teams; teams manage members and worklogs
- Worklogs move through a strict 5-state lifecycle with role-based permissions
- Ratings are private to organization managers (original owner + accepted co-owner)
- Invitations are sent through Resend with React Email templates

## Architecture Overview

- Framework: Next.js 16 App Router
- Language: TypeScript
- Database: Prisma 7 + PostgreSQL, with the Prisma client generated to `app/generated/prisma/`
- Styling: Tailwind CSS 4 with custom theme variables in `app/globals.css`
- Auth: Auth.js v5 with Google OAuth + Prisma adapter
- Email: Resend SDK + React Email templates
- Runtime: Node.js-compatible, using PrismaPg adapter

## Stable Domain Model

### Auth.js Models

```prisma
model Account {
  id                String  @id @default(cuid())
  userId            String  @map("user_id")
  type              String
  provider          String
  providerAccountId String  @map("provider_account_id")
  refresh_token     String? @db.Text
  access_token      String? @db.Text
  expires_at        Int?
  token_type        String?
  scope             String?
  id_token          String? @db.Text
  session_state     String?

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
  @@map("accounts")
}

model Session {
  id           String   @id @default(cuid())
  sessionToken String   @unique @map("session_token")
  userId       String   @map("user_id")
  expires      DateTime
  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("sessions")
  @@index([userId])
  @@index([expires])
}

model VerificationToken {
  identifier String
  token      String
  expires    DateTime

  @@unique([identifier, token])
  @@map("verification_tokens")
}
```

### Core Models

```prisma
model User {
  id            String    @id @default(cuid())
  name          String?
  email         String?   @unique
  emailVerified DateTime? @map("email_verified")
  image         String?
  accounts      Account[]
  sessions      Session[]
  ownedOrganizations Organization[] @relation("OrganizationOwner")
  ownedTeams    Team[]    @relation("TeamOwner")
  memberships   TeamMember[]
  worklogs      Worklog[]
  ratings       Rating[]
  organizationInvitations OrganizationInvitation[]

  @@map("users")
}

model Organization {
  id          String   @id @default(cuid())
  name        String
  description String?
  credits     Int      @default(0)
  ownerId     String   @map("owner_id")
  owner       User     @relation("OrganizationOwner", fields: [ownerId], references: [id])
  teams       Team[]
  invitations OrganizationInvitation[]
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@map("organizations")
  @@index([ownerId])
}

model Team {
  id                     String        @id @default(cuid())
  name                   String
  description            String?
  project                String?
  credits                Int          @default(0)
  organizationId         String?      @map("organization_id")
  organization           Organization? @relation(fields: [organizationId], references: [id])
  organizationWasDeleted Boolean       @default(false) @map("organization_was_deleted")
  ownerId                String       @map("owner_id")
  owner                  User         @relation("TeamOwner", fields: [ownerId], references: [id])
  members                TeamMember[]
  worklogs               Worklog[]
  createdAt              DateTime     @default(now())
  updatedAt              DateTime     @updatedAt

  @@map("teams")
  @@index([organizationId])
  @@index([ownerId])
}

model TeamMember {
  id        String   @id @default(cuid())
  teamId    String   @map("team_id")
  userId    String?  @map("user_id")
  email     String
  token     String?  @unique
  status    MemberStatus @default(PENDING)
  invitedAt DateTime @default(now())
  joinedAt  DateTime?

  team      Team     @relation(fields: [teamId], references: [id], onDelete: Cascade)
  user      User?    @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([teamId, userId])
  @@unique([teamId, email])
  @@index([userId])
  @@index([status])
  @@index([userId, status])
  @@index([teamId, status])
  @@map("team_members")
}

model OrganizationInvitation {
  id             String   @id @default(cuid())
  organizationId String   @map("organization_id")
  userId         String?  @map("user_id")
  email          String
  token          String?  @unique
  role           OrganizationInvitationRole @default(LEADER)
  status         MemberStatus @default(PENDING)
  invitedAt      DateTime @default(now())
  joinedAt       DateTime?
  expiresAt      DateTime? @map("expires_at")

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  user          User?       @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([organizationId, userId])
  @@unique([organizationId, email])
  @@index([userId])
  @@index([status])
  @@index([role])
  @@index([expiresAt])
  @@index([userId, status])
  @@index([organizationId, role, status])
  @@index([organizationId, status])
  @@map("organization_invitations")
}

enum OrganizationInvitationRole {
  LEADER
  CO_OWNER
}

model Worklog {
  id             String        @id @default(cuid())
  title          String
  description    String        @db.Text
  githubLink     String?
  progressStatus ProgressStatus @default(STARTED)
  deadline       DateTime?
  userId         String        @map("user_id")
  teamId         String        @map("team_id")
  createdAt      DateTime      @default(now())
  updatedAt      DateTime      @updatedAt

  user           User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  team           Team          @relation(fields: [teamId], references: [id], onDelete: Cascade)
  ratings        Rating[]
  attachments    WorklogAttachment[]

  @@map("worklogs")
  @@index([userId])
  @@index([teamId])
  @@index([userId, progressStatus])
  @@index([userId, createdAt])
  @@index([teamId, createdAt])
  @@index([createdAt])
  @@index([deadline])
}

model Rating {
  id        String   @id @default(cuid())
  value     Int
  comment   String?  @db.Text
  worklogId String   @map("worklog_id")
  raterId   String   @map("rater_id")
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  worklog   Worklog  @relation(fields: [worklogId], references: [id], onDelete: Cascade)
  rater     User     @relation(fields: [raterId], references: [id], onDelete: Cascade)

  @@unique([worklogId, raterId])
  @@map("ratings")
}

model WorklogAttachment {
  id        String   @id @default(cuid())
  worklogId String   @map("worklog_id")
  url       String
  fileName  String
  mimeType  String
  size      Int
  kind      String
  createdAt DateTime @default(now())

  worklog Worklog @relation(fields: [worklogId], references: [id], onDelete: Cascade)

  @@map("worklog_attachments")
}

enum MemberStatus {
  PENDING
  ACCEPTED
  REJECTED
  EXPIRED
}

enum ProgressStatus {
  STARTED
  HALF_DONE
  COMPLETED
  REVIEWED
  GRADED
}
```

## Auth, Invitations, and Email Rules

- Google OAuth must stay restricted to `@nu.edu.pk` and `@isb.nu.edu.pk`.
- Use `hd` plus the `signIn` callback for defense in depth.
- GitHub OAuth is disabled by default and should remain that way unless explicitly re-enabled.
- Invitation payloads are array-based: `emails: string[]` for invite endpoints.
- Organization invite payloads support `inviteType: LEADER | CO_OWNER`.
- Only the original organization owner can send co-owner invites.
- Accepted co-owners can send leader invites.
- Accepted leaders cannot send organization-level invites.
- LEADER and CO_OWNER invitations are distinct and mutually exclusive roles; do not keep simultaneous leader/co-owner states for a recipient.
- Original owners can upgrade an existing PENDING leader invitation to a PENDING CO_OWNER invitation by replacing its role; do not skip it as a duplicate pending invite.
- Inviting an ACCEPTED leader as CO_OWNER must transition that row to a PENDING CO_OWNER invitation (role replacement), not a dual-role state.
- Accepted leaders can link teams to organizations. Co-owner status must not be treated as leader status for team-link permissions.
- Invitation routes must normalize+dedupe incoming email arrays before processing.
- Existing `PENDING` invites and already-equivalent `ACCEPTED` role invites must be skipped (do not re-send duplicate transactional emails).
- If an invite send fails after creating/updating an invitation row, rollback state (or remove newly created row) so retries can re-send.
- Invitation links must come from `getInvitationActionUrls()`.
- Invitation accept/reject endpoints must resolve invitations by token only; do not allow invitation-id fallback on public handlers.
- Invitation accept/reject endpoints must require authenticated recipients and verify invitation ownership (`userId` match when present, otherwise normalized email match) before mutating status.
- `EMAIL_LINK_BASE_URL` is the canonical override for email links.
- Do not use localhost links in transactional emails.
- `EMAIL_REPLY_TO` is intentionally removed and should not be reintroduced.
- Invitation templates should use the real inviter email, not fabricated mailto addresses.
- Email templates must share the same visual language as the app: app palette, app spacing, clean typography, and consistent footer copy.

## Worklog and Rating Rules

- Worklog status transitions are strict: `STARTED -> HALF_DONE -> COMPLETED -> REVIEWED -> GRADED`.
- Never allow backdoor state changes that skip a step.
- Ratings are visible only to organization owners and accepted co-owners.
- Organization-level worklog manager actions (grading/rating flows) are allowed for organization owners and accepted co-owners.
- Team members and team owners must never receive rating payloads from member/team worklog APIs.
- Org-deleted teams (`organizationWasDeleted=true`) are read-only except for organizationId-only re-link updates.

## API Conventions

- Use Zod validation from `lib/validations.ts` for request bodies.
- All route `catch` blocks must call `handleApiError()` from `lib/api-utils.ts`.
- Keep all `/api/*` responses `Cache-Control: no-store`.
- Keep create mutations on the existing idempotency pattern where applicable.
- Invitation APIs should return explicit processed counts and per-email outcome statuses (`sent`, `skipped`, `failed`) for UI consistency.
- Prefer `refetchQueries(specificKey)` over broad invalidation when fresh network data must be guaranteed immediately.
- Invitation and worklog routes should fail closed on auth and validation errors.
- Team member counts used by UI cards/stats must represent accepted invitees only; add owner separately when rendering "total members".

## Prisma and Database Rules

- Always import Prisma through `lib/prisma.ts`.
- Do not import `PrismaClient` from `@prisma/client` directly.
- Use migration files for schema changes: `npx prisma migrate dev --name <name>`.
- Never use `prisma db push` for tracked schema changes.
- `prisma.config.ts` owns the datasource URL.
- `app/generated/prisma/` is the canonical client output location.

## Runtime and Deployment Rules

- `proxy.ts` is the Next.js 16 auth proxy entrypoint.
- Export must be `auth as proxy`, not middleware.
- Do not add a `runtime` export to `proxy.ts`.
- `AUTH_TRUST_HOST=true` is required for local `npm run start` testing, not for Vercel.
- Keep `vercel.json` focused on cron jobs and deployment scheduling.
- Preserve `Cache-Control: no-store` for API responses to avoid React Query + browser cache collisions.

## UI and Component Conventions

- Keep the component structure modular: `components/ui`, `components/forms`, `components/teams`, `components/worklog`, `components/emails`, etc.
- Use shadcn/ui patterns for accessible primitives.
- Prefer Lucide React icons.
- Use React Hook Form + Zod for forms.
- Use TipTap for worklog rich-text editing.
- Use date-fns for date utilities.
- Use TanStack Query for server state.
- Use React Email for transactional emails.
- Keep dashboard and invitation UI responsive and role-aware.

## Pagination and Idempotency

- Paginated endpoints should return `{ data, meta }` with page, limit, total, totalPages, and hasNextPage.
- Hooks should accept page and limit parameters where pagination exists.
- The idempotency token is per component/hook instance and should be reset after success.
- `withIdempotency()` must wrap the actual create action inside a transaction.

## Important Stable Paths

- Auth config: `lib/auth.ts`
- Prisma singleton: `lib/prisma.ts`
- RBAC helpers: `lib/auth-utils.ts`
- Validation schemas: `lib/validations.ts`
- Email utilities: `lib/email/utils.ts`
- Email templates: `components/emails/`
- Idempotency wrapper: `app/api/_idempotency.ts`
- Dashboard endpoint: `app/api/dashboard/route.ts`
- Sidebar stats endpoint: `app/api/sidebar/stats/route.ts`
- Team invite endpoint: `app/api/teams/[teamId]/invite/route.tsx`
- Org invite endpoint: `app/api/organizations/[organizationId]/invite/route.ts`
- Invitation accept/reject endpoints: `app/api/invitations/[token]/accept/route.tsx` and `app/api/invitations/[token]/reject/route.tsx`

## Verification After Meaningful Changes

Run this sequence after a real code change:

```bash
npm run prettier
npm run lint
npm run build
```

If build fails due stale `.next` artifacts after schema or route changes, clear `.next` and rerun the sequence.

## What Belongs Here

- Stable architecture and domain rules
- Hard constraints that rarely change
- Security, auth, cache, and Prisma conventions
- Stable file locations and API patterns

## What Does Not Belong Here

- Temporary implementation status
- Work-in-progress notes
- Bug-fix history
- File-by-file change logs
- Detailed plans that are already complete

## Keep This File Authoritative

- Prefer stable facts over session notes.
- Keep it shorter than a full design doc, but detailed enough to prevent repeated mistakes.
- Update it only when a rule or architecture pattern has genuinely changed.
