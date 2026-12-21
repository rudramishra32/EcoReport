import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// GitHub Pages project sites are served from /<repo>/, so the built asset URLs must
// carry that prefix. Derive it from the repository name instead of hard-coding it,
// and keep the domain root for user sites (<user>.github.io), local development and
// hosts such as Render. Set VITE_BASE to override (for example a custom domain).
const repository = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? ''
const isUserSite = repository.toLowerCase().endsWith('.github.io')
const pagesBase =
  process.env.GITHUB_ACTIONS === 'true' && repository && !isUserSite ? `/${repository}/` : '/'

export default defineConfig({
  base: process.env.VITE_BASE || pagesBase,
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'vendor-map', test: /node_modules[\\/](leaflet|react-leaflet|@react-leaflet)[\\/]/, priority: 25 },
            { name: 'vendor-charts', test: /node_modules[\\/](recharts|d3-.*|victory-vendor)[\\/]/, priority: 20 },
            { name: 'vendor-motion', test: /node_modules[\\/]framer-motion[\\/]/, priority: 15 },
          ],
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
})
