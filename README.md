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
- **Report Submission:** Log issues with category, severity, GPS coordinate detection / Google Maps link, and photo evidence.
- **Personal Dashboard & Registry:** Track the live resolution status and timestamped updates of your own submitted reports.
- **Self-Registration:** Create a new citizen account anytime via **Join Community** / **Sign Up**.

### Administrator Account (`admin`)
- **Operations Console:** View system-wide KPIs (`All Reports`, `Pending Review`, `In Progress`, `Resolved`) and live resolution progress bar.
- **Moderation & Triage Queue:** Filter all neighborhood submissions by status or severity, update report status inline, and attach custom official review notes saved to each report's audit timeline.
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
| Database & Auth | PostgreSQL (`pg`) with automatic in-memory fallback + HMAC-signed `HttpOnly` cookies & Bearer session tokens |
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

## Optional PostgreSQL Setup

To persist accounts and reports in PostgreSQL:

1. Create a PostgreSQL database named `ecoreport`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and a `SESSION_SECRET` (at least 32 characters).
3. Start the app (`npm run dev`). The schema and default `admin@ecoreport.in` / `citizen@ecoreport.in` accounts initialize automatically on first connection.

---

## Deploying to Vercel

This repository is pre-configured for zero-config Vercel deployment via `vercel.json` and `/api/index.js`:

1. Import the repository into Vercel (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
2. Add environment variables if connecting PostgreSQL (`DATABASE_URL`, `SESSION_SECRET`). Without `DATABASE_URL`, the serverless API runs with cold-start-resilient signed session cookies and encrypted account persistence.
3. Deploy and test **Admin Login** (`admin@ecoreport.in` / `EcoAdmin@2026`) or **User Login** (`citizen@ecoreport.in` / `EcoCitizen@2026`).

---

## Commands

| Command | Action |
| :--- | :--- |
| `npm run dev` | Start unified Express + Vite dev server on port 3000 |
| `npm run build` | Type-check and build production frontend (`dist/`) |
| `npm start` | Run production server serving `dist/` and `/api/*` |
