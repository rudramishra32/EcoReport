# EcoReport

**Report, track, and visualize local environmental issues on an interactive civic registry and India GIS map.**

EcoReport is a full-stack civic-tech application where citizens report neighborhood environmental concerns (waste, water, air, noise, tree damage, and drainage) with exact GPS coordinates and photo evidence, while administrators triage submissions, record resolution audit notes, inspect analytics, and oversee registered accounts.

---

## Case Study Login Credentials

Use the pre-configured accounts below to test Citizen vs. Administrator workflows immediately after launching locally or on Vercel.

| Role | User ID (Email) | Password | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **Administrator** | `admin@ecoreport.in` | `EcoAdmin@2026` | Operations Console, triage & status transitions (`Pending` → `In Progress` → `Resolved`), custom municipal audit notes, CSV registry export, India-wide analytics, and registered users directory |
| **Citizen (Demo User)** | `citizen@ecoreport.in` | `EcoCitizen@2026` | Submit new geotagged environmental reports with photo uploads, track personal report timelines, and view personal dashboard metrics |

> You can override these defaults in production by setting `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, `DEMO_USER_EMAIL`, `DEMO_USER_PASSWORD`, and `DEMO_USER_NAME` in your environment variables.

---

## Role-Based Feature Breakdown (Citizen vs. Admin)

### Citizen Account (`user`)
- **Report Submission:** Log issues with category, severity, interactive GPS coordinate map pin / Google Maps link, and before-cleanup photo evidence.
- **Public Community Feed & Neighbor Verification:** Browse all neighborhood environmental reports publicly, filter between **All Neighborhood Reports** and **My Reports**, sort by **Most Verified**, and upvote/verify active local issues.
- **Personal Dashboard:** Track the live status and timestamped updates of your own submitted reports.
- **Self-Registration:** Create a new citizen account anytime via **Join Community** / **Sign Up**.

### Administrator Account (`admin`)
- **Operations Console:** View system-wide KPIs (`All Reports`, `Pending Review`, `In Progress`, `Resolved`) and live resolution progress bar.
- **Before-and-After Cleanup Proof:** Attach an **after-cleanup verification photo** (`resolution_photo`) alongside official audit notes when transitioning reports to `Resolved` (rendered side-by-side in the report modal).
- **Moderation & Triage Queue:** Filter all neighborhood submissions by status or severity, inspect neighbor verification counts, and update report status inline.
- **Registry Export:** Download the filtered community report registry as a CSV file (`Export CSV`) for municipal or case-study reporting.
- **Registered Accounts Directory:** Inspect all community and administrator accounts, their roles, join dates, and total report counts.
- **Full Analytics & India GIS Map:** Analyze category distributions, resolution rates, and state/city environmental feeds across 36 states & union territories.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Framer Motion |
| Maps & Charts | Leaflet, React-Leaflet, Recharts |
| Backend | Node.js, Express 5, Multer, bcryptjs |
| Database & Auth | PostgreSQL (`pg` / Neon Postgres) with automatic zero-config cookie & memory fallback + HMAC-signed `HttpOnly` cookies & Bearer tokens |
| Deployment | Vercel (`vercel.json` + `/api/index.js`) or Node (`npm start`) |

---

## Quick Start (Local)

Requires **Node.js 22+** and npm.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The unified server runs Express `/api/*` routes alongside the Vite dev server—no separate backend terminal or database setup is required to start exploring.

---

## Neon Postgres Setup Guide (Vercel Production Persistence)

Without `DATABASE_URL`, EcoReport runs in zero-config mode (encrypted HTTP-only cookie + memory fallback). Cookie storage has a ~4 KB browser limit, so inline photo uploads and older submissions reset across devices or cold starts. Connecting **Neon Postgres** (free serverless PostgreSQL) gives full multi-user persistence, photo proof storage, and neighbor upvote tracking on Vercel:

1. **Create a Neon Project:** Sign in at [neon.tech](https://neon.tech) and click **New Project** (choose a region close to your Vercel deployment, such as `aws-ap-southeast-1` Singapore or `aws-us-east-1`).
2. **Copy the Pooled Connection String:** In your Neon dashboard under **Connection Details**, select **Pooled connection** (`-pooler` hostname) and copy the Postgres URI ending in `?sslmode=require` (for example: `postgresql://neondb_owner:...@ep-...-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`).
3. **Configure Vercel Environment Variables:** Open your Vercel project → **Settings → Environment Variables** and add:
   - `DATABASE_URL` = your Neon pooled connection string (`?sslmode=require`)
   - `SESSION_SECRET` = a random string at least 32 characters long (e.g. run `openssl rand -hex 32`)
4. **Redeploy (Auto-Bootstrap):** Trigger a redeploy in Vercel. On the first API request, `backend/src/app.js` automatically runs the schema migration (`users`, `reports` with `resolution_photo_url`, `report_verifications`, `report_status_updates`) and seeds the default `admin@ecoreport.in` and `citizen@ecoreport.in` accounts—no manual SQL execution needed.

> **Local PostgreSQL:** You can also use the exact same `DATABASE_URL` variable in a local `.env` file (`cp .env.example .env`) to connect `npm run dev` to Neon or a local Postgres database.

---

## Deploying to Vercel

This repository is pre-configured for zero-config Vercel deployment via `vercel.json` and `/api/index.js`:

1. Import the repository into Vercel with **Root Directory** left **blank** (repo root `.` — do **not** select `backend`). `vercel.json` automatically configures Framework Preset: **Vite**, Install Command: `npm install --include=dev`, Build Command: `npm run build`, and Output Directory: `dist`.
2. Optionally add `DATABASE_URL` (see the **Neon Postgres Setup Guide** above) and `SESSION_SECRET` in Vercel Environment Variables. Without `DATABASE_URL`, the serverless API still starts immediately with zero-config encrypted cookies so login, signup, and demos always work.
3. Deploy and test **Admin Login** (`admin@ecoreport.in` / `EcoAdmin@2026`) or **User Login** (`citizen@ecoreport.in` / `EcoCitizen@2026`).

---

## Commands

| Command | Action |
| :--- | :--- |
| `npm run dev` | Start unified Express + Vite dev server on port 3000 |
| `npm run build` | Type-check and build production frontend (`dist/`) |
| `npm start` | Run production server serving `dist/` and `/api/*` |
