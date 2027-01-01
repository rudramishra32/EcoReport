# EcoReport

**Student full-stack civic-tech prototype · Environmental issue reporting & map visualization**

EcoReport demonstrates how citizens can submit simulated environmental reports and how administrators can review, track and visualize them through a civic registry and interactive India map.

> **Prototype only.** Not an official municipal reporting service. Use fictional locations, synthetic accounts and sample images; do not submit identifiable people or real sensitive data.

## Features

| Citizen workflow | Administrator workflow (isolated demo only) |
|---|---|
| Geotagged issue submissions and photo evidence | Review queue, severity and status triage |
| Community feed and neighbor verification | Resolution notes and before/after evidence |
| Personal report progress | Analytics, registry export and account directory |

Report lifecycle: Pending → In Progress → Resolved.

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, Framer Motion |
| Maps & charts | Leaflet, React-Leaflet, Recharts |
| Backend | Node.js, Express, Multer, bcryptjs |
| Data & authentication | Optional PostgreSQL/Neon, demo cookie/in-memory fallback, signed sessions |
| Deployment | Vercel or local Node server |

## Run locally

Requires Node.js 22+ and npm.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. Express serves the API alongside the Vite development server. Without `DATABASE_URL`, the application uses demo storage; browser cookie limits and serverless restarts can affect persistence.

```bash
npm run lint
npm run build
npm start
```

## Demo access & security boundary

The application currently seeds demo users and a default administrator account, including when PostgreSQL is connected. Publicly known default credentials are **not secure production authentication**. The public community feed is also intentionally accessible.

- Use a separate disposable environment and a synthetic-only dataset. Do not attach a production or real-user database to a public demo.
- Remove public administrator access and disable default account provisioning before production use; a non-privileged demo citizen must never receive administrator permissions or access real records.
- Configure a unique `SESSION_SECRET` and private administrator credentials through environment variables, not source code. Rotate exposed credentials and revoke existing sessions; changing an environment variable alone may not update an account already persisted in PostgreSQL.
- **Current limitation:** the code still contains default credentials and fallback session-key behavior. Isolation between demo and real data has not been implemented or verified. Server-side access-control and data-isolation tests are needed before production use. Keep public demos restricted or offline until this is addressed.

## Optional persistence & deployment

Vercel is configured at the repository root, with the frontend built into `dist/` and API served via `api/index.js`.

For an isolated test deployment, a separate disposable Neon/PostgreSQL database can be configured using `DATABASE_URL` and a unique `SESSION_SECRET`. The application bootstraps its schema automatically. Do not use a real-data database with the current prototype.

See [environment variable template](.env.example) for supported configuration names. This project demonstrates frontend/backend integration, API workflows, visualization and persistence concepts; it is not a production-ready civic registry.
