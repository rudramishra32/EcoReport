# EcoReport — Product Context

## Purpose
EcoReport is a civic environmental registry and neighborhood issue-tracking web app focused on Indian cities and wards. Citizens document local waste, water, air, noise, drainage, and urban canopy problems with exact GPS coordinates and field evidence photos, verify issues reported by neighbors, and track resolution progress transparently.

## Users & Roles
- **Visitors (signed out)**: Browse public neighborhood reports, inspect the India issue map, review before-and-after cleanup proof galleries, and view SDG 11 & 13 alignment.
- **Citizens (`user`)**: Everything visitors can do, plus submit new geotagged reports with photo evidence, manage their personal dashboard (`My Reports`), and upvote/verify active community reports.
- **Administrators (`admin`)**: Restricted operational console for system-wide moderation, status transitions, attaching before-and-after cleanup proof photos, official audit notes, CSV registry export, full analytics dashboards, and registered account oversight.

## Security & Authorization Boundaries
- Normal users and visitors never see or access admin-only views (`Operations Console`, `Analytics`, user directory, CSV export, status controls, proof upload).
- Admin routes (`/api/admin/users`, `/api/analytics/summary`, `PATCH /api/reports/:id/status`) enforce server-side authentication and live role verification.
- Other citizens' internal database `user_id` values are masked on public reads while owners retain access to their own submissions.
- Auth tokens are held strictly in memory alongside `HttpOnly` cookies with origin/header CSRF verification on cookie mutations.

## Operating Context & Constraints
- React 19 + TypeScript + Vite 8 + Tailwind v4 frontend with Express 5 backend.
- Zero-config fallback (encrypted HTTP-only cookies + in-memory store) when `DATABASE_URL` is absent; full PostgreSQL persistence (e.g. Neon) when configured.
- Ready for Vercel deployment from repository root (`vercel.json` + `/api/index.js`).
- Light-surface civic daylight aesthetic tailored for outdoor/mobile field submission and desktop administrative review.
- Voice: plain, calm, civic, transparent — never hyperbolic or pseudo-technical.
