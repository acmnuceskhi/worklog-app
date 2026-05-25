# Project Status: Completed (but live)

**Last active development:** April 3, 2026  
**Final version tag:** `v1.0.0-completed`  
**Last meaningful commit:** `172465456c7708f5a70d58554ec53566f887c850` – "feat(branding): integrate worklog branding elements into ui components"

## Current state

- The application is **still deployed** on Vercel.
- All environment variables (`AUTH_SECRET`, `DATABASE_URL`, `RESEND_API_KEY`, `CRON_SECRET`, etc.) have been **rotated**.
- The PostgreSQL database has been **cleared** (all user data, worklogs, ratings removed) using `prisma migrate reset`. The database instance remains live.
- **Google OAuth** credentials have been **rotated** (new client secret) and the app continues to work.
- **GitHub OAuth** was deleted (not used by the application).
- New users can still sign up via Google, create organizations, teams, and worklogs – the app is fully functional but starts from an empty state.

## What this means for future developers or maintainers

If you fork or restart development:

- All environment variables must be **re‑generated** (see `.env.example` for the full list).
- The `DATABASE_URL` must point to a fresh Prisma Postgres instance (or your own PostgreSQL database).
- OAuth apps (Google) need to be re‑created or the existing credentials can be reused (they are already rotated).
- No other special steps are required – the code is production‑ready and can be redeployed as‑is.

## Known technical details (for reference)

- Domain‑restricted OAuth is **intentional** – only `@nu.edu.pk` and `@isb.nu.edu.pk` can sign up (see `lib/auth.ts`). This is a feature, not a limitation.
- Idempotency keys are cleaned up by a scheduled cron job (still active).
- The API has no rate limiting – this was not needed for the intended academic use case.

## Performance & Database Limitations

The application functions correctly, but some Prisma queries exhibit suboptimal patterns that could impact database usage under heavy load:

- **N+1 query patterns** in certain list endpoints (e.g., fetching organizations/teams with nested counts and member details)
- **Over-fetching** in some worklog retrieval queries (selecting full rows where partial fields would suffice)
- **Lack of query batching** for related data fetches (could benefit from `findMany` with `include` or `select` optimizations)
- **Missing composite indexes** for some frequently filtered column combinations

**Impact**: With many active users, these inefficiencies could cause database request counts to exceed free tier quotas (e.g., Prisma Postgres limits). For small-to-moderate usage, the current implementation is adequate.

**Potential improvements** (if development resumes):
- Rewrite list queries to use nested `select` and avoid N+1 patterns
- Add query result caching where appropriate (TanStack Query already handles client-side caching)
- Audit and add composite indexes for hot query paths
- Use Prisma's query logging to identify additional bottlenecks

**Status**: No performance work is planned. The project is archived and documented for transparency.

For full setup instructions, see [`README.md`](./README.md).
