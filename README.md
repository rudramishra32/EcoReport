# EcoReport

**Student civic-tech prototype for environmental stewardship**

EcoReport demonstrates a full-stack environmental registry: citizens can document local concerns, add a location and photo evidence, verify nearby reports, and track review progress. The India map provides geographic context; administrators can review reports and publish resolution evidence.

> Portfolio demonstration, not an official municipal or emergency service. Use synthetic accounts and reports in the public demo; never enter real personal information.

## Try the public demo

[Open EcoReport](https://eco-report-lcdf.vercel.app/). First-time visitors can start or skip the optional highlighted walkthrough. To replay it later, select **Help · Take a tour**; use Back, Next, Skip or Finish, and pause with **Try this screen** to interact independently.

- Open **Issue Map** or **Reports** without logging in to explore synthetic examples.
- To practise submitting, choose **Sign Up** and create a fictional citizen account (for example, an `example.invalid` email). No built-in credentials are provided. Use a fictional location and manually type latitude/longitude `0,0` or paste `https://www.google.com/maps?q=0,0` instead of using your real GPS. A photo is optional; never upload personal evidence. Review and submit only if you choose to.
- View **My Reports** and **My Dashboard** after signing in. Administrator access stays private and is not part of the public walkthrough. Demo data is temporary; the tour never signs you in, requests GPS, grants access or submits a form.

## Experience

- **Opening experience:** cinematic environmental photography and editorial typography.
- **Interactive help:** optional first-visit coach marks, replay, pause/resume, keyboard controls and mobile placement.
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

Open <http://localhost:3000>. The default local mode uses only synthetic demo storage, without a database. Create a fictional citizen account using an `example.invalid` email; no built-in login credentials are provided.

```bash
npm run lint
npm run build
npm run test:security
npm run test:tour
npm run test:logic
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

New uploads must be actual decodable JPEG, PNG or WebP files (2 MiB input, 12 megapixels maximum). They are resized to at most 1200 pixels per side and re-encoded as WebP, stripping original EXIF/GPS metadata and trailing bytes. Never upload real personal photos to the demo. Historical private images are not rewritten.

The demo disables device GPS and address lookup; manually pin only a fictional location. Hosted Vercel pages prohibit geolocation via Permissions-Policy. Same-origin mutations require browser request verification, cookies are HTTP-only and SameSite=Lax by default, and CSP limits script, media and network sources. A separate frontend must be explicitly allowed with `FRONTEND_ORIGIN` and reviewed for cross-origin cookies; no wildcard CORS. Rate limits are bounded, process-local abuse controls, not distributed Vercel quotas. Use a shared store and moderation before any real deployment.

See [environment settings](backend/.env.example). Vercel builds the frontend to `dist/` and serves the API via `api/index.js`. Configure each environment separately; test with disposable synthetic data before any deployment.

### Audit notes and remaining boundaries

- New demo accounts require fictional `*.invalid` email addresses. Demo report IDs are randomized across server instances. The temporary account, report, verification, and audit-event store is capped; capacity returns a friendly retry response instead of growing indefinitely. Browser fallback reports and votes are authenticated with a purpose and citizen identity; old temporary fallback cookies will no longer restore after upgrade. Demo accounts and evidence can still disappear after a cold start.
- Admin CSV exports neutralize spreadsheet formulas and approved map links are validated in both the API and UI. Unsupported remote media URLs are not rendered. Legacy private upload requests require an approved session, a database-referenced file and a valid image; files are re-encoded on response, not rewritten on disk.
- Private registry reports are intentionally shared among approved private accounts. Ownership identifiers are hidden from other citizens; report status updates and account directory are admin-only. Session cookies remain HttpOnly and mode separated. Sessions are signed and time-limited, but logout clears client credentials rather than revoking all copied tokens across instances. Production use would require centralized session revocation, durable rate limiting, abuse controls and monitored storage.
- Local development binds loopback by default and no longer accepts arbitrary host names. Hosted Vercel security headers remain in force. Render's optional private bootstrap requires owner-supplied allowed origin and secret; no stale demo credentials or data are injected into the database.
- Reachable Git history was checked for credential patterns and filenames: older versions contained public fallback signing material and demo credentials which are already removed from current code. Treat any historically reused secrets as exposed; rotate them privately and review cloud environment settings. A repository scan cannot inspect host-side secret values or deleted/unreachable history. Regex screening does not prove absence of every possible secret.
