# 🌱 EcoReport

**Report, track and visualise local environmental issues on an interactive map.**

EcoReport is a civic-tech demo where citizens report problems such as air and water pollution, sewage overflow, plastic waste, tree felling and waste dumping, and moderators review and act on them.

## ✨ Features

- 🗺️ **Map reporting:** pin an issue, choose a category, describe it and attach a photo
- 📊 **Dashboard:** issue counts and severity charts by Indian state and district
- 🔄 **Status tracking:** submitted, under review, resolved or rejected
- 🔐 **Accounts:** secure sign-in with user and moderator roles
- 👀 **Preview mode:** explore the app with sample data, no database needed

## 🛠️ Tech Stack

| Layer              | Technologies                                            |
| ------------------ | ------------------------------------------------------- |
| Frontend           | React 19, TypeScript, Vite, Tailwind CSS, Framer Motion |
| Maps & charts      | Leaflet, React-Leaflet, Recharts                        |
| Backend (optional) | Node.js, Express, PostgreSQL                            |
| Auth               | express-session, bcryptjs                               |
| Deployment         | GitHub Actions, Render                                  |

## 🚀 Quick Start

Requires **Node.js 22.12+** and npm.

```bash
npm run install:all
npm run dev
```

Open `http://localhost:5173`. Windows users can run `setup-windows.bat` instead of the first command.

## 🗄️ Backend Setup (Optional)

Needed for accounts and saved reports. Requires **PostgreSQL 15+**.

1. Create a database named `ecoreport`.
2. In `backend/.env`, set `DATABASE_URL` and a `SESSION_SECRET` of at least 32 characters.
3. In the root `.env`, set `VITE_API_BASE_URL=http://localhost:4000`.
4. Initialise the database and start the API:

```bash
npm --prefix backend run db:init
npm run dev:backend
```

5. In a second terminal, run `npm run dev`.

Check the API at `http://localhost:4000/api/health`.

## 📜 Commands

| Command               | Action               |
| --------------------- | -------------------- |
| `npm run dev`         | Start the frontend   |
| `npm run dev:backend` | Start the API        |
| `npm run dev:full`    | Start both           |
| `npm run build`       | Build for production |
| `npm run preview`     | Preview the build    |

## 📁 Project Structure

```
├── src/          # React app
├── components/   # Map and UI components
├── lib/          # Utilities and sample data
├── public/       # Images and GeoJSON
└── backend/      # Express API and database schema
```

## 📝 Notes

- Map tiles and reverse geocoding need an internet connection.
- Photos are stored in `backend/uploads/`. Use durable object storage in production.
- Never commit `.env` files or put secrets in `VITE_` variables.

See [`backend/README.md`](backend/README.md) for roles, database and storage details.
