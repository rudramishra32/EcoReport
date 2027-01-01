# EcoReport

**Student civic-tech prototype for environmental stewardship**

EcoReport demonstrates a full-stack environmental registry: citizens can document local concerns, add a location and photo evidence, verify nearby reports, and track review progress. The India map provides geographic context; administrators can review reports and publish resolution evidence.

> Portfolio demonstration, not an official municipal or emergency service. Use synthetic accounts and reports in the public demo; never enter real personal information.

## Experience

- **Opening experience:** cinematic environmental photography and editorial typography.
- **Citizen workspace:** dashboard, community feed, guided three-step reporting, issue map, report details and activity updates.
- **Administration:** private sign-in, moderation queue, cleanup evidence, CSV export, account directory and category/resolution insights.
- **Responsive design:** forest green, warm ivory, sage and gold; keyboard-focus states, reduced-motion support, mobile report cards and labelled status indicators.

Report lifecycle: Pending → In Progress → Resolved.

## Stack

React · TypeScript · Vite · Tailwind CSS · Framer Motion · Leaflet · Express · PostgreSQL (private mode only)

## Local development

Node.js 22+ and npm:

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. The default local mode uses only synthetic demo storage, without a database. Create a fictional citizen account; no built-in login credentials are provided.

```bash
npm run lint
npm run build
npm run test:security
```

## Security boundary

- **Public demo:** set `ECO_MODE=demo` and a fresh `SESSION_SECRET` for hosted environments. **Do not set `DATABASE_URL`.** Demo storage is isolated in memory/cookies. A restricted demo administrator can be provisioned privately using `DEMO_ADMIN_EMAIL` and `DEMO_ADMIN_PASSWORD` (at least 16 characters).
- **Private mode:** set `ECO_MODE=private`, a separate PostgreSQL `DATABASE_URL`, fresh `SESSION_SECRET`, and non-demo `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Pre-provision approved citizen accounts and explicitly allow their emails via `PRIVATE_USER_EMAILS`. Public signup is disabled.
- Private requests verify the account and role server-side. Database outages fail closed; demo and private sessions are mode-separated. Existing database accounts and reports are not removed or overwritten.

Generate a unique 32-byte random hex secret for each hosted deployment:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Never commit the generated secret. Review and rotate previously exposed credentials; do not approve legacy demo identities. Existing administrator passwords must match the configured private password, so use a fresh admin identity or complete an owner-reviewed rotation.

See [environment settings](.env.example). Vercel builds the frontend to `dist/` and serves the API via `api/index.js`. Configure each environment separately; test with disposable synthetic data before any deployment.
