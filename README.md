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
| Data & authentication | Mode-isolated demo cookies/in-memory store or private PostgreSQL, signed sessions |
| Deployment | Vercel or local Node server |

## Run locally

Requires Node.js 22+ and npm.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. Express serves the API alongside the Vite development server. Local development defaults to isolated demo mode (no database). Create a fictional citizen account through Sign Up. Browser cookie limits and serverless restarts can affect demo persistence.

```bash
npm run lint
npm run build
```

## Demo access & security boundary

**Demo mode:** public sample reports, sign-up for synthetic citizen accounts only, no access to PostgreSQL. There are no built-in sign-in credentials. To demonstrate administrator workflows privately, configure a separate `DEMO_ADMIN_EMAIL` and `DEMO_ADMIN_PASSWORD` (at least 16 characters, never published). Admin access exists only inside that isolated sample store. Do not enter real information or upload real personal photos.

**Private mode:** require explicit `ECO_MODE=private`, PostgreSQL `DATABASE_URL`, fresh random `SESSION_SECRET`, new non-demo `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Public sign-up is disabled. Existing approved citizen accounts must be provisioned by the administrator and listed in `PRIVATE_USER_EMAILS`; review the list independently before enabling access. Require passwords of at least 16 characters. The server rechecks the current database role and approved identity on private requests; reports, uploads, analytics and the account directory are not anonymous. Approved private citizens can view the shared private report feed, by design.

Private database outages fail closed instead of switching to demo data. Demo and private sessions use separate signing keys and versioned modes even if the configured secret is accidentally reused. There is no deterministic fallback key: local demo may generate an ephemeral random key on startup, and hosted/private mode requires a configured 32-byte random hex secret.

## Deployment checklist

Vercel is configured at the repository root; frontend builds to `dist/`, with API via `api/index.js`. Configure environment variables separately for every deployment environment:

- Public prototype: `ECO_MODE=demo`, a fresh random `SESSION_SECRET`, **no** `DATABASE_URL`, no private admin credentials. For a restricted demonstration with an admin, set only the `DEMO_ADMIN_*` values privately.
- Private instance: as above with private mode and separate data. Disallow all old demo accounts in the approved identity list.
- Generate an independent secret per deployment: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Never commit the result, and rotate any previously exposed credentials and tokens.
- Existing database accounts/reports are not deleted or overwritten. Use a new private admin email; if an admin with that email already exists, startup requires the configured password to match its existing password hash. Have the owner review and rotate existing credentials through their protected database administration process, and never add old demo identities to the allowlist.
- Test on disposable synthetic data first. This remains a student prototype, not a production-ready civic registry.

See [environment variable template](.env.example) for configuration names.

Run security regression checks with `npm run test:security`.
