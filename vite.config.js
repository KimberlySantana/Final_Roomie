import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// base './' makes built asset paths relative, so the site works on GitHub Pages
// at https://<owner>.github.io/<repo>/ whatever the repository is named.
// The app uses hash routing (#dashboard, #chores, ...), so no SPA fallback is needed.
export default defineConfig({
  base: './',
  plugins: [react()],
})
