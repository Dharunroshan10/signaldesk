# SignalDesk

A modern, self-hostable **Notification Center & User Segmentation CRM** for SaaS and AI SaaS startups.

Connect **Supabase**, **Firebase**, **Stripe**, any custom backend via **REST API**, or even a **frontend-only website with no backend at all** using a single `<script>` tag. Segment users dynamically, trigger automations on backend events, and deliver notifications through a real-time **In-App Notification Bell** (SSE) and **Email** (Sandbox, Resend, or Custom SMTP).

## Features

- **No-Backend 1-Tag Web Install** (`GET /api/sdk/bell.js`):
  - Drop `<script src=".../api/sdk/bell.js" data-public-key="pk_live_..." async></script>` into any website (HTML, React, Next.js, Webflow, Framer).
  - Auto-generates persistent visitor IDs in `localStorage` when `userId` is omitted.
  - Safe browser endpoints (`POST /api/v1/widget/identify`, `POST /api/v1/widget/track`) with anti-spoofing (browsers cannot modify `billingStatus` or `mrrCents`).
- **Backend & Billing Connectors**:
  - **Supabase** (`POST /api/webhooks/supabase/[workspaceId]`) — `INSERT` / `UPDATE` / `DELETE` database webhooks.
  - **Firebase** (`POST /api/webhooks/firebase/[workspaceId]`) — Auth & Firestore triggers with `customClaims`.
  - **Stripe** (`POST /api/webhooks/stripe/[workspaceId]`) — checkout, subscription lifecycle, `invoice.payment_failed` / `invoice.paid` with automatic `paid` / `past_due` / `churned` tagging and MRR tracking.
  - **REST API v1** (Bearer `sk_live_...`): `POST /api/v1/users/identify`, `POST /api/v1/events/track`, `POST /api/v1/notifications/send`.
- **Users CRM & Dynamic Segments**:
  - Filter by plan, billing state, backend source, MRR, credits, tags, `lastActiveDaysAgo`, and custom attributes (`attr.<key>`).
  - Live `AND` / `OR` rule builder with real-time audience preview.
- **Multi-Channel Campaigns & Automations**:
  - Broadcast to All Users, a Segment, or a Single User across In-App Bell and Email.
  - Safe `{{variable}}` template interpolation (`{{name}}`, `{{plan}}`, `{{credits}}`, `{{attr.*}}`, `{{event.*}}`).
  - Per-user channel and category opt-out preferences respected automatically (`skipped_preference`).
- **BYOP Email Delivery**:
  - Local **Sandbox capture** (inspectable HTML preview inside Delivery Logs), **Resend API**, or **Custom SMTP** via `nodemailer`.
- **Live Bell Playground** (`/playground`):
  - Impersonate any synced user, push live SSE notifications, test automation events, and inspect mark-read / archive / preference syncing.

## Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript), React 19
- **Database:** Prisma 6 + SQLite locally (PostgreSQL-ready — change `provider = "postgresql"` in `prisma/schema.prisma` for production Postgres / Supabase / Neon)
- **Email:** Resend REST API, Nodemailer (SMTP), built-in Sandbox capture
- **Testing:** Vitest (unit + end-to-end API tests)

## Getting Started

```bash
npm install
cp .env.example .env   # or create .env with DATABASE_URL="file:./dev.db"
npx prisma db push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Optional: load sample demo data for exploration with `npm run db:seed` (or click **Load sample data** in **Settings**). Click **Clear all data** in **Settings** anytime to start fresh.

## Testing

```bash
npm run test:unit
npm run build
# With server running on http://localhost:3000:
npm run test:e2e
```

## Security Note

Never commit `.env`, SQLite `*.db` files, or secret API keys (`sk_live_...`, `whsec_...`). Upgrade `next` to the latest patched 15.x release before deploying publicly.
