# Worklog App

> ⚠️ **Project Completed** – Active development has ended. The live deployment is functional but starts with an empty database. Credentials have been rotated. See [`STATUS.md`](./STATUS.md) for details.

A hierarchical worklog tracking system for organizations, teams, and members with credits management, 5-state progress tracking, and rating system.

## Features

The application provides a comprehensive set of tools for managing worklogs across organizational hierarchies.

- **Three-Tier Hierarchy**: Organization Owner → Team Owner → Team Member
- **Credits Management**: Add/subtract/set credits for organizations and teams
- **5-State Progress Tracking**: STARTED → HALF_DONE → COMPLETED → REVIEWED → GRADED
- **Rating System**: Organization owners rate worklogs 1-10 (hidden from team members/owners)
- **File Attachments**: Support for images and documents as worklog evidence
- **OAuth Authentication**: Google OAuth with Auth.js v5, restricted to `@nu.edu.pk` / `@isb.nu.edu.pk` domains
- **Team Management**: Invite members via email, set deadlines, review worklogs
- **Role-Based Access Control**: Strict permissions based on organizational hierarchy

## Tech Stack

The application is built using modern web technologies with a focus on type safety, developer experience, and production-grade performance.

- **Framework**: Next.js 16 with App Router
- **Database**: Prisma 7 + PostgreSQL
- **Styling**: Tailwind CSS 4
- **Authentication**: Auth.js v5 (Google OAuth, restricted to university domains)
- **Validation**: Zod for API request validation
- **Email**: Resend SDK with React Email templates

## Getting Started

1. **Install dependencies**:

   ```bash
   npm install
   ```

2. **Set up environment variables**:

   ```bash
   cp .env.example .env
   # Configure DATABASE_URL, AUTH_SECRET (Google OAuth), and AUTH_TRUST_HOST=true (for local prod testing)
   ```

3. **Run database migrations & seed**:

   ```bash
   npx prisma migrate dev
   npm run db:seed
   ```

4. **Start development server**:

   ```bash
   npm run dev
   ```

Open [http://localhost:3000](http://localhost:3000) to view the application.

## Documentation

Comprehensive documentation is available to help you understand the codebase, set up the development environment, and integrate with the API.

- **[api-documentation.md](./api-documentation.md)** - Complete API reference
- **[onboarding.md](./onboarding.md)** - Repository navigation and file organization
- **[.github/copilot-instructions.md](./.github/copilot-instructions.md)** - AI coding guidelines
- **[STATUS.md](./STATUS.md)** - Project completion and deployment status

## Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run start` - Start production server
- `npm run lint` - Run ESLint
- `npm run prettier` - Format code with Prettier
- `npm run db:seed` - Seed database with initial data
- `npx prisma studio` - Open Prisma Studio (database GUI)
- `npx prisma migrate dev` - Run database migrations
