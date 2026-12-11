# Roomie

Roomie is a BUS 4498 team-final project: a roommate chore-management application
designed to help roommates create fair chore schedules based on preferences,
availability, and past chore assignments.

## Stack

- React
- Vite
- JavaScript
- Supabase (planned)
- GitHub (planned)

## Development

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Other available commands:

```bash
npm run lint
npm run build
npm run preview
```

## Deploying to GitHub Pages

The site is built and published by `.github/workflows/deploy.yml` on every push to
`main`. GitHub Pages must serve the built `dist/` folder, not the source files, so in
the repository's **Settings → Pages**, set **Source** to **GitHub Actions** (once).
