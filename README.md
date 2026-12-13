# EcoReport

EcoReport is a React + TypeScript (Vite) frontend with an optional Node.js/Express + PostgreSQL API.

## Requirements

- Windows 10/11, macOS, or Linux
- Node.js **22.12+** (recommended: current Node.js 22 LTS) and npm
- VS Code
- PostgreSQL 15+ and pgAdmin only if you want persistent accounts/reports through the backend

## Quick setup on Windows

1. Install Node.js 22 LTS from the official Node.js website and restart VS Code.
2. Extract the ZIP to a normal folder (not inside the ZIP or a protected Windows folder).
3. Open the extracted `EcoReport-main` folder in VS Code (**File → Open Folder**).
4. Double-click `setup-windows.bat`, or run `npm run install:all` in the VS Code terminal. This installs both frontend and backend npm dependencies and creates local environment-file templates if missing.
5. Start the frontend with `npm run dev` and open the local address printed in the terminal (normally `http://localhost:5173`).

The frontend runs in **preview mode** with sample data without PostgreSQL. This is the simplest way to verify the UI.

## VS Code setup

The `.vscode` folder contains recommended extensions, editor settings, and tasks. In VS Code, open **Terminal → Run Task** and choose an EcoReport task. Recommended extensions are suggested when the folder opens.

## Optional backend + database

The backend is not required for frontend preview. To enable signup/login, report submission, persistent reports, and sessions:

1. Install PostgreSQL and create a database named `ecoreport` using pgAdmin.
2. Edit `backend/.env`: set `DATABASE_URL` with your local PostgreSQL username/password and set `SESSION_SECRET` to a random secret of at least 32 characters. Never share or commit this file.
3. Initialize the database: `npm --prefix backend run db:init`.
4. Start the API in a second terminal: `npm --prefix backend run dev`.
5. Keep the frontend running with `npm run dev`. The root `.env` should contain `VITE_API_BASE_URL=http://localhost:4000`.

Check the API at `http://localhost:4000/api/health`. It should report a healthy database connection.

## Commands

| Command | Purpose |
|---|---|
| `npm run install:all` | Install frontend and backend dependencies |
| `npm run dev` | Start frontend in preview mode |
| `npm run dev:backend` | Start backend API (requires configured PostgreSQL) |
| `npm run dev:full` | Start frontend and backend together |
| `npm run build` | Type-check and build frontend for production |
| `npm run preview` | Preview the production build |

## Project Structure

```
EcoReport-main/
├── .env.example                  # Frontend environment variables template
├── .github/
│   └── workflows/
│       └── deploy-pages.yml      # GitHub Actions for Vite/GitHub Pages deployment
├── .gitignore                    # Git ignore rules (node_modules, dist, .env, etc.)
├── index.html                    # Vite entry HTML
├── next-env.d.ts                 # Next.js type declarations
├── package.json                  # Frontend dependencies & scripts
├── package-lock.json
├── render.yaml                   # Render.com deployment config
├── setup-windows.bat             # One-click Windows setup script
├── scripts/
│   └── dev.mjs                   # Concurrent frontend + backend dev runner
├── tsconfig.json                 # Root TypeScript config
├── tsconfig.app.json             # App TypeScript config
├── vite.config.ts                # Vite + Tailwind CSS config
├── public/                       # Static assets
│   ├── apple-icon.png
│   ├── icon.svg
│   ├── icon-dark-32x32.png
│   ├── icon-light-32x32.png
│   ├── placeholder-logo.png
│   ├── placeholder-logo.svg
│   ├── placeholder-user.jpg
│   ├── placeholder.jpg
│   ├── placeholder.svg
│   ├── geo/
│   │   ├── india-districts.json
│   │   └── india-states.json
│   └── issues/
│       ├── air-pollution.png
│       ├── plastic-pollution.png
│       ├── sewage-overflow.png
│       ├── tree-felling.png
│       ├── waste-dumping.png
│       └── water-pollution.png
├── src/                          # Frontend source
│   ├── App.tsx                   # Main app component
│   ├── api.ts                    # API client functions
│   ├── location.ts               # Location / geocoding helpers
│   ├── main.tsx                  # Vite React entry point
│   ├── map.css                   # Map-specific styles
│   ├── styles.css                # Global styles
│   ├── types.ts                  # Shared TypeScript types
│   ├── vite-env.d.ts             # Vite env type declarations
│   └── data/
│       └── indian-states.json
├── components/                   # React components
│   ├── ui/
│   │   └── button.tsx            # Reusable button component
│   └── eco-map/                  # Map & dashboard components
│       ├── boundary-layers.tsx
│       ├── eco-dashboard.tsx
│       ├── issue-layers.tsx
│       ├── issue-popup.ts
│       ├── leaflet-setup.ts
│       ├── map-breadcrumbs.tsx
│       ├── map-search.tsx
│       ├── map-view.tsx
│       ├── scope-stats.tsx
│       ├── severity-legend.tsx
│       ├── side-panel.tsx
│       └── view-controller.tsx
├── lib/                          # Utilities & mock data
│   ├── utils.ts
│   └── issues/
│       ├── meta.ts
│       ├── sample-issues.ts
│       ├── states.ts
│       └── types.ts
└── backend/                      # Node.js + Express API
    ├── .env.example              # Backend environment template
    ├── package.json              # Backend dependencies & scripts
    ├── package-lock.json
    ├── README.md                 # Backend-specific setup & roles
    ├── db/
    │   └── schema.sql            # PostgreSQL schema
    ├── src/
    │   ├── server.js             # Express API server
    │   └── init-db.js            # Database initialization script
    └── uploads/                  # Local photo storage (gitignored)
```

## Notes

- The frontend uses Vite, React, TypeScript, Tailwind CSS, Leaflet, and Recharts.
- The backend uses Express and PostgreSQL. The browser never connects directly to PostgreSQL.
- Map tiles and reverse geocoding require an internet connection.
- Uploaded photos are stored locally by the API in `backend/uploads/`; production hosting should use durable object storage.
- Do not put database passwords or server secrets in variables prefixed with `VITE_`.

See [`backend/README.md`](backend/README.md) for backend roles, database, and photo-storage details.
