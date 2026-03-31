# CLAUDE.md

Repo-specific guidance for agents working in this project.

## Core Stack

- Next.js 16 App Router + TypeScript
- Prisma 7 + PostgreSQL (`app/generated/prisma` output)
- Auth.js v5
- Tailwind CSS 4
- TanStack Query
- Resend + React Email templates

## Verify After Changes

Run this sequence after meaningful edits:

```bash
npm run prettier
npm run lint
npm run build
```

## Agent Workflow Hygiene

- Keep this file concise and high-signal; avoid long implementation history.
- Explore relevant files before editing, then implement with focused changes.
- Keep context focused: avoid mixing unrelated tasks in one long thread.
- Prefer explicit verification criteria (lint/build/tests) over assumptions.

## Non-Negotiable Rules

- Use `lib/prisma.ts` singleton. Do not import Prisma client from `@prisma/client` directly.
- Use migration files for schema changes: `npx prisma migrate dev --name <name>`.
- Never use `prisma db push` for tracked schema changes.
- Keep all API routes `Cache-Control: no-store` (do not add positive `max-age` on `/api/*`).
- Keep mutation routes wrapped with existing idempotency pattern where applicable.
- All API `catch` blocks must use `handleApiError()` from `lib/api-utils.ts`.

## Access Control and Privacy

- Worklog status transitions are strict: `STARTED -> HALF_DONE -> COMPLETED -> REVIEWED -> GRADED`.
- Ratings are visible only to organization owners and accepted co-owners.
- Organization-level worklog manager actions (grading/rating flows) are allowed for organization owners and accepted co-owners.
- Team members and team owners must never receive rating payloads from member/team worklog APIs.
- Org-deleted teams (`organizationWasDeleted=true`) are read-only except organization re-link via organizationId-only update.

## Auth and Invitations

- Google OAuth is primary and restricted to `@nu.edu.pk` and `@isb.nu.edu.pk`.
- GitHub provider exists in code but is currently disabled.
- Invitation payloads are array-based (`emails: string[]`) for invite endpoints.
- Organization invite payload supports `inviteType: LEADER | CO_OWNER`.
- Only the original organization owner can send co-owner invites.
- Accepted co-owners can send leader invites.
- Accepted leaders cannot send organization-level invites.
- LEADER and CO_OWNER invitations are distinct and mutually exclusive roles; avoid simultaneous leader/co-owner states for the same recipient.
- Original owners may upgrade an existing pending leader invite to a pending co-owner invite by replacing role on the same row; treat this as an upgrade, not a duplicate skip.
- Inviting an accepted leader as CO_OWNER must transition the same row to a pending co-owner invite (role replacement), not a dual-role state.
- Accepted leaders can link teams to an organization. Co-owner status must not be treated as leader status for team-link permissions.
- Invitation links in email must be generated from `getInvitationActionUrls()`.
- Invitation accept/reject routes must use token-only resolution (no invitation-id fallback on public handlers).
- Invitation accept/reject routes must require authenticated recipients and enforce invitation ownership (`userId` match when present, otherwise normalized email match) before state changes.
- `EMAIL_LINK_BASE_URL` is the canonical override for outbound email links.
- Team and organization invite routes must normalize+dedupe email lists per request.
- Existing `PENDING` invitations and already-equivalent `ACCEPTED` role invitations must be skipped (not re-sent) and surfaced as `skipped` outcomes.
- If email sending fails after invitation upsert, routes must rollback invite state (or remove newly created row) so resends remain possible.
- Team member counts shown in cards/stats should count accepted invitees only, with the owner added separately when showing total members.

## Email Rules

- Email templates must use shared email design tokens to stay aligned with app branding.
- No fake contact addresses in template content.
- Reply-to override is intentionally removed; do not reintroduce `EMAIL_REPLY_TO`.
- Current operational mode is invite-focused transactional email with no-reply sender style.
- Resend webhook-dependent suppression improvements are optional/future and must not be required for core invite flows.

## Useful Commands

```bash
npm run dev
npm run db:seed
npx prisma studio
```

## Keep This File Lean

- Prefer short, high-signal rules.
- Remove stale implementation-history details.
- Avoid duplicating docs that can be inferred from code.
